import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, CloudUpload, Download, Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { HOST } from '../lib/core';
import { timeAgo } from '../lib/format';
import { t, tc, tn, tr } from '../lib/i18n.ts';
import { qk, useSession } from '../lib/queries';
import { noNameText, subscriptions } from '../lib/service';
import { checkNames, exportText, parseNames, saveTextFile } from '../lib/subsFile';
import { setSubscribed, useSync, syncNow } from '../lib/sync';
import { confirmDialog, isHubDecline, toast } from '../lib/store';
import { Button } from './ui';

function save() {
  syncNow().catch((e) => toast.fail(t('Could not save your subscriptions to QDN'), e));
}

/** One line on the Subscriptions page: is the list saved for your other devices? */
export function SyncChip() {
  const session = useSession();
  const { phase, pending, lastSync, error } = useSync();
  if (!session || phase === 'off') return null;
  if (phase === 'pulling' || phase === 'waiting' || phase === 'publishing') {
    return (
      <span className="sync-chip" role="status">
        <Loader2 className="spin" /> {phase === 'publishing' ? t('Saving to QDN…') : phase === 'waiting' ? t('Fetching your saved list…') : t('Checking your other devices…')}
      </span>
    );
  }
  if (phase === 'error' || pending > 0) {
    return (
      <span className="sync-chip warn" role="status" title={error ? tr(error) : undefined}>
        {phase === 'error' ? <AlertTriangle /> : <CloudUpload />}
        {phase === 'error' ? t('Not synced') : tn(pending, '{n} change on this device only', '{n} changes on this device only')}
        <button className="sync-chip-action" onClick={save}>
          {phase === 'error' ? t('Try again') : tc('verb', 'Sync')}
        </button>
      </span>
    );
  }
  return (
    <span className="sync-chip ok" role="status" title={lastSync ? t('Checked {when}', { when: timeAgo(lastSync) }) : undefined}>
      <Check /> {t('Synced across your devices')}
    </span>
  );
}

/** The Settings card. */
export function SyncSettings() {
  const session = useSession();
  const { phase, name, pending, lastSync, error } = useSync();
  const busy = phase === 'pulling' || phase === 'publishing';
  if (!session) return <div className="faint">{t('Sign in to keep your subscriptions in step on every device.')}</div>;
  if (!name) return <div className="faint">{noNameText(t('Your subscriptions stay on this device: syncing needs a Qortal name, which keeps the encrypted copy.'))}</div>;
  return (
    <>
      <div className="settings-row">
        <div className="grow">
          <div className="settings-title">
            {phase === 'error' ? (
              t('Last sync failed')
            ) : pending > 0 ? (
              tn(pending, '{n} change not saved yet', '{n} changes not saved yet')
            ) : phase === 'waiting' ? (
              t('Fetching your saved list…')
            ) : phase === 'publishing' ? (
              t('Saving to QDN…')
            ) : !lastSync ? (
              t('Checking your subscriptions…')
            ) : (
              <>
                <span className="hide-sm">{t('Subscriptions synced')}</span>
                <span className="show-sm">{tc('short for Subscriptions synced', 'Subs synced')}</span>
              </>
            )}
          </div>
          <div className="faint settings-hint">
            {phase === 'error' && error ? `${tr(error)} · ` : ''}
            {lastSync ? t('Checked {when}', { when: timeAgo(lastSync) }) : t('Not checked yet')}
          </div>
        </div>
        <Button size="sm" variant={pending > 0 || phase === 'error' ? 'primary' : undefined} loading={busy} onClick={save}>
          {t('Sync now')}
        </Button>
      </div>
      <div className="faint settings-hint">
        {t('Saved to QDN under {name}, encrypted so only your account can read it. Other devices pick up changes within a minute; each save costs the 0.01 QORT publish fee and asks for your OK in {app}.', { name, app: HOST })}
      </div>
    </>
  );
}

/** Export to a file and import from one (Q-Tube, classic Q-Tube, YouTube Takeout CSV, or names one per line). */
export function SubsFileButtons() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const doExport = async () => {
    try {
      const names = await subscriptions();
      if (!names.length) return toast.info(t('No subscriptions to export yet'));
      await saveTextFile(`qtube-subscriptions-${new Date().toISOString().slice(0, 10)}.json`, exportText(names));
    } catch (e) {
      if (!isHubDecline(e)) toast.fail(t('Could not export'), e);
    }
  };

  const doImport = async (file: File) => {
    try {
      const wanted = parseNames(await file.text());
      if (!wanted.length) return toast.fail(t('Nothing to import'), new Error(t('No channel names found in that file.')));
      const checking = (done: number) => setBusy(t('Checking {done}/{total}…', { done, total: wanted.length }));
      checking(0);
      const { found, missing } = await checkNames(wanted, checking);
      setBusy(null);
      const have = new Set((await subscriptions()).map((n) => n.toLowerCase()));
      const add = found.filter((n) => !have.has(n.toLowerCase()));
      if (!add.length) {
        return toast.info(
          found.length ? t('Already subscribed to all of them') : t('None of these channels are on Qortal'),
          missing.length ? tn(missing.length, '{n} not found: {names}', '{n} not found: {names}', { names: `${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}` }) : undefined,
        );
      }
      const { ok } = await confirmDialog({
        title: tn(add.length, 'Subscribe to {n} channel?', 'Subscribe to {n} channels?'),
        body: (
          <div className="col gap-8">
            <div className="faint">{add.length > 12 ? tn(add.length - 12, '{names} and {n} more', '{names} and {n} more', { names: add.slice(0, 12).join(', ') }) : add.join(', ')}</div>
            {found.length > add.length && <div className="faint">{tn(found.length - add.length, '{n} already subscribed.', '{n} already subscribed.')}</div>}
            {missing.length > 0 && <div className="faint">{tn(missing.length, '{n} not on Qortal: {names}', '{n} not on Qortal: {names}', { names: `${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}` })}</div>}
          </div>
        ),
        confirmLabel: t('Subscribe'),
      });
      if (!ok) return;
      await setSubscribed(add, true);
      void qc.invalidateQueries({ queryKey: qk.subs });
      void qc.invalidateQueries({ queryKey: ['channel'] });
      toast.success(tn(add.length, 'Subscribed to {n} channel', 'Subscribed to {n} channels'));
    } catch (e) {
      setBusy(null);
      toast.fail(t('Could not import'), e);
    }
  };

  return (
    <div className="settings-row">
      <div className="grow">
        <div className="settings-title">{t('Export or import')}</div>
        <div className="faint settings-hint">{busy ?? t('A file from Q-Tube, a YouTube subscriptions.csv, or channel names one per line.')}</div>
      </div>
      <div className="row gap-8 wrap">
        <Button size="sm" icon={<Download />} onClick={() => void doExport()}>
          {tc('verb', 'Export')}
        </Button>
        <Button size="sm" icon={<Upload />} loading={Boolean(busy)} onClick={() => input.current?.click()}>
          {tc('verb', 'Import')}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json,.csv,.txt,application/json,text/csv,text/plain"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void doImport(f);
          }}
        />
      </div>
    </div>
  );
}
