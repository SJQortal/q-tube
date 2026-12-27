// "Subtitles for …": add subtitle files to a published video, and change or delete the ones you
// added, under any of your names. Opened from the player's subtitle menu and from Watch → More.
import { useQuery } from '@tanstack/react-query';
import { Captions, Clock, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HOST } from '../../lib/core';
import { num, qort } from '../../lib/format';
import { locale, t, tc, tn, tr } from '../../lib/i18n.ts';
import { resourceKey, unitFee, usesPublicNode, type FileTombstone, type PublishResource } from '../../lib/publishVideo';
import { queryClient, useActiveName, useRecentNames, useSession, useSetActiveName } from '../../lib/queries';
import { noNameText, signIn } from '../../lib/service';
import { confirmDialog, errorText, toast } from '../../lib/store';
import { fetchBody, fetchMeta, LOAD_FAIL, readBody } from '../../lib/subtitles/body';
import { cueText, parseCues, shiftText, type Cue } from '../../lib/subtitles/cues';
import { dedupe, describeRow, type Track } from '../../lib/subtitles/describe';
import { clearDrafts, draftsNeed, useSubDrafts } from '../../lib/subtitles/drafts';
import { rememberSent, subtitlesKey, useSubtitleRows, type SubRow, type SubsFor } from '../../lib/subtitles/find';
import { storageTag, trackName } from '../../lib/subtitles/languages';
import { inSendOrder, sendTracks, subtitleResource, tombstone, tooLargeForPublicNode, trackResource } from '../../lib/subtitles/publish';
import { useSubtitleTarget } from '../../lib/subtitles/target';
import { NameSwitch } from '../NameSwitch';
import { T } from '../T';
import { Banner, Button, Modal, Skeleton, Spinner } from '../ui';
import { SubsRow, TrackFieldsForm, type KindFields } from './SubsEdit';
import { TrackLabel, trackShort } from './TrackLabel';
import '../../styles/subtitles-menu.css';

const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

/** The row a resource becomes, shown until the node lists it. */
const rowOf = (r: PublishResource | FileTombstone): SubRow => ({
  name: r.name,
  service: 'FILE',
  identifier: r.identifier,
  size: r.data64 === 'RA==' ? 32 : Math.round(((r.data64?.length ?? 0) * 3) / 4),
  created: Date.now(),
  metadata: 'title' in r ? { title: r.title, description: r.description } : undefined,
});

type Target = { name: string; identifier: string };

export default function SubsManager({ video, onClose }: { video: SubsFor; onClose: () => void }) {
  const session = useSession();
  const names = useMemo(() => session?.names ?? [], [session]);
  const active = useActiveName();
  const setActive = useSetActiveName();
  const recent = useRecentNames();
  const target = useSubtitleTarget(video);
  const { rows, loading } = useSubtitleRows(target);
  const mineRows = useMemo(() => rows.filter((r) => names.some((n) => same(n, r.name))), [rows, names]);
  // The details of your own tracks, read whole: they are published again when you change one.
  const mine = useQuery({
    queryKey: ['subtitles-mine', target?.name, target?.identifier, mineRows.map((r) => `${r.identifier}@${r.updated ?? r.created}`).join(' ')],
    queryFn: async () => dedupe(await Promise.all(mineRows.map(async (r) => describeRow(r, { channel: video.name, me: names }, r.metadata?.description?.startsWith('sub ') && !r.updated ? null : ((await fetchMeta(r))?.meta ?? null))))),
    enabled: mineRows.length > 0,
    staleTime: 60_000,
    placeholderData: (old) => old,
  });
  const kept = mineRows.length ? (mine.data?.kept ?? []) : [];
  const older = mineRows.length ? (mine.data?.older ?? []) : [];

  const [tab, setTab] = useState<'add' | 'yours'>('add');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [fee, setFee] = useState(0.01);
  // The files picked here belong to this window.
  const [token] = useState(() => ({}));
  const drafts = useSubDrafts().filter((d) => d.target === token);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => {
    let on = true;
    void unitFee().then((f) => on && setFee(f));
    return () => {
      on = false;
      stop.current?.abort();
      clearDrafts(token);
    };
  }, [token]);

  /** Publishes and shows the result at once; true when everything went through. */
  async function send(resources: (PublishResource | FileTombstone)[], replaces: boolean, done: string): Promise<boolean> {
    if (!target) return false;
    setError(null);
    const ctrl = new AbortController();
    stop.current = ctrl;
    setBusy(t('Confirm in {host}…', { host: HOST }));
    try {
      const big = resources.find((r) => 'title' in r && tooLargeForPublicNode(r));
      if (big && (await usesPublicNode()) === true) throw new Error(t('These subtitles are too large for a public node (about 330 KB of text at most). A Qortal node of your own takes them.'));
      const r = await sendTracks(resources, {
        publicKey: session?.publicKey,
        replaces,
        signal: ctrl.signal,
        onStep: (s) => setBusy(s === 'room' ? t('Waiting for the network to confirm earlier transactions, about a minute…') : s === 'check' ? t('Checking what went through…') : t('Confirm in {host}…', { host: HOST })),
      });
      const through = resources.filter((x) => r.landed.has(resourceKey(x)));
      if (through.length) {
        rememberSent(through.map(rowOf));
        const key = subtitlesKey(target);
        void queryClient.invalidateQueries({ queryKey: key });
        setTimeout(() => void queryClient.invalidateQueries({ queryKey: key }), 20_000);
      }
      if (through.length === resources.length) {
        toast.success(done);
        return true;
      }
      if (r.cancelled) toast.info(t('Not published: you declined in {host}.', { host: HOST }));
      else setError(r.error ?? t('Some subtitles were not published.'));
      return false;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(null);
      stop.current = null;
    }
  }

  // ---------------------------------------------------------------- adding

  /** Your track that a picked file would stand next to as a twin: it is replaced instead. */
  const twin = (d: (typeof drafts)[number]) =>
    kept.find((x) => same(x.name, active) && d.tag && x.tag && storageTag(x.tag) === storageTag(d.tag) && x.kind === d.kind && (x.auto ?? '') === (d.auto ?? '') && (x.label ?? '').trim() === d.label.trim());
  const replaced = drafts.filter(twin);

  async function add() {
    if (!target || !active) return;
    const need = draftsNeed(drafts);
    if (need) {
      setShowErrors(true);
      setError(need);
      return;
    }
    let resources: PublishResource[];
    try {
      resources = await Promise.all(inSendOrder(drafts).map((d) => subtitleResource(d, { name: active, video: target, replace: twin(d)?.identifier })));
    } catch (e) {
      setError(errorText(e));
      return;
    }
    const n = resources.length;
    if (await send(resources, replaced.length > 0, n === 1 ? t('Subtitles published') : tn(n, '{n} subtitle file published', '{n} subtitle files published'))) {
      clearDrafts(token);
      setShowErrors(false);
      setTab('yours');
    }
  }

  async function remove(track: Track) {
    const { ok } = await confirmDialog({
      title: t('Delete {name}?', { name: trackShort(track) }),
      body: t('Deleting publishes an empty replacement ({fee}). It cannot be undone, and copies may stay on other nodes.', { fee: qort(fee, 2) }),
      confirmLabel: t('Delete'),
      tone: 'danger',
    });
    if (ok) await send([tombstone(track)], true, t('Subtitles deleted'));
  }

  const who = !session ? (
    <Banner tone="info">
      {t('Sign in to add subtitles.')}{' '}
      <Button size="sm" onClick={() => void signIn()}>
        {t('Sign in')}
      </Button>
    </Banner>
  ) : !active ? (
    <Banner tone="info">{noNameText(t('You need a Qortal name to publish subtitles. Register one in {host}, then come back.', { host: HOST }))}</Banner>
  ) : null;
  const requests = Math.ceil(drafts.length / 20);

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      dirty={drafts.length > 0 || Boolean(busy)}
      wide
      title={t('Subtitles')}
      icon={<Captions />}
      footer={
        <>
          {busy && (
            <span className="row gap-8 faint" role="status">
              <Spinner /> {busy}
            </span>
          )}
          <span className="grow" />
          <Button variant="ghost" onClick={onClose} disabled={Boolean(busy)}>
            {t('Close')}
          </Button>
          {tab === 'add' && !who && (
            <Button variant="primary" loading={Boolean(busy)} disabled={!drafts.length || !target} onClick={() => void add()}>
              {drafts.length > 1 ? tn(drafts.length, 'Publish {n} file', 'Publish {n} files') : t('Publish')}
              {drafts.length > 0 && ` · ${qort(drafts.length * fee, 2)}`}
            </Button>
          )}
        </>
      }
    >
      <div className="subs-manager">
        {video.title && (
          <p className="faint">
            <T text="For <b>{title}</b>" tags={{ b: (x) => <b>{x}</b> }} vars={{ title: video.title }} />
          </p>
        )}
        {who ?? (
          <>
            <div className="subs-tabs" role="tablist" aria-label={t('Subtitles')}>
              <button type="button" role="tab" aria-selected={tab === 'add'} onClick={() => setTab('add')}>
                {tc('subtitles', 'Add')}
              </button>
              <button type="button" role="tab" aria-selected={tab === 'yours'} onClick={() => setTab('yours')}>
                {mineRows.length ? tc('subtitles', 'Yours ({n})', { n: kept.length || mineRows.length }) : tc('subtitles', 'Yours')}
              </button>
            </div>
            {tab === 'add' ? (
              <>
                {active && session && (
                  <div className="subs-as">
                    {t('Publish as')}
                    <NameSwitch value={active} names={names} primary={session.primaryName} recent={recent} onChange={setActive} disabled={Boolean(busy)} />
                  </div>
                )}
                <SubsRow target={token} disabled={Boolean(busy)} showErrors={showErrors} title={t('Subtitle files')} hint={t('SRT, VTT or ASS files, up to 2 MB each. Names like Movie.en.srt set the language. You can pick or drop several at once.')} />
                {replaced.map((d) => (
                  <p key={d.id} className="pub-hint">
                    {t('You already published {track} for this video: {file} replaces it. Give it a label to keep both.', { track: trackShort(twin(d)!), file: d.sourceName })}
                  </p>
                ))}
                {requests > 1 && <p className="pub-hint">{tn(requests, '{host} will ask you {n} time: at most 20 files go in one request.', '{host} will ask you {n} times: at most 20 files go in one request.', { host: HOST })}</p>}
              </>
            ) : loading || (mineRows.length > 0 && mine.isPending) ? (
              <Skeleton h={90} r={12} />
            ) : !mineRows.length ? (
              <p className="faint">{t('You have not added subtitles to this video.')}</p>
            ) : (
              <ul className="subs-list">
                {kept.map((track) => (
                  <TrackItem key={track.id} track={track} target={target} fee={fee} busy={Boolean(busy)} several={names.length > 1} onSend={send} onDelete={() => void remove(track)} onError={setError} />
                ))}
                {older.map((track) => (
                  <li key={track.id} className="subs-item">
                    <div className="subs-item-row">
                      <span className="subs-item-name">
                        <TrackLabel track={track} showDate />
                      </span>
                      <span className="faint">{tc('subtitles', 'Older copy')}</span>
                      <Button size="sm" icon={<Trash2 />} disabled={Boolean(busy)} onClick={() => void remove(track)}>
                        {t('Delete')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- one published track

function TrackItem({ track, target, fee, busy, several, onSend, onDelete, onError }: { track: Track; target: Target | null; fee: number; busy: boolean; several: boolean; onSend: (r: PublishResource[], replaces: boolean, done: string) => Promise<boolean>; onDelete: () => void; onError: (text: string | null) => void }) {
  const [open, setOpen] = useState<'edit' | 'timing' | null>(null);
  const [fields, setFields] = useState<KindFields>({ tag: track.tag, kind: track.kind, auto: track.auto, from: track.from, label: track.label });
  const [shift, setShift] = useState(0);
  const [first, setFirst] = useState<Cue | null>(null);
  const [reading, setReading] = useState(false);

  /** The track's text as it is published now. */
  const read = async () => {
    setReading(true);
    try {
      const raw = await fetchBody(track, { wait: true });
      const body = raw == null ? null : readBody(raw);
      if (!body || !parseCues(body.text).length) throw new Error(LOAD_FAIL);
      return body;
    } finally {
      setReading(false);
    }
  };
  const toggle = async (what: 'edit' | 'timing') => {
    onError(null);
    if (open === what) return setOpen(null);
    setOpen(what);
    if (what === 'timing' && !first)
      try {
        setFirst(parseCues((await read()).text)[0]);
      } catch (e) {
        onError(tr(errorText(e)));
        setOpen(null);
      }
  };
  const save = async () => {
    onError(null);
    if (!fields.tag) return onError(t('Choose the language of the subtitles.'));
    try {
      const body = await read();
      const change = open === 'timing' ? { tag: track.tag ?? fields.tag, kind: track.kind, auto: track.auto, from: track.from, label: track.label } : { ...fields, tag: fields.tag };
      const r = trackResource({ ...change, name: track.name, identifier: track.identifier, video: target ?? undefined, text: open === 'timing' ? shiftText(body.text, shift) : body.text, format: body.format, source: track.file ?? `${trackName(track.tag).english}.srt` });
      if (await onSend([r], true, open === 'timing' ? t('The new timing is published') : t('Subtitles updated'))) {
        setOpen(null);
        setShift(0);
        setFirst(null);
      }
    } catch (e) {
      onError(tr(errorText(e)));
    }
  };
  const clock = (s: number) => `${Math.floor(s / 60)}:${(Math.max(0, s) % 60).toFixed(1).padStart(4, '0')}`;
  const move = (d: number) => setShift((x) => Math.round((x + d) * 10) / 10);

  return (
    <li className="subs-item">
      <div className="subs-item-row">
        <span className="subs-item-name">
          <TrackLabel track={track} community={several} />
        </span>
        <span className="subs-item-tools">
          <Button size="sm" icon={<Pencil />} disabled={busy} aria-expanded={open === 'edit'} onClick={() => void toggle('edit')}>
            {t('Edit')}
          </Button>
          <Button size="sm" icon={<Clock />} disabled={busy} aria-expanded={open === 'timing'} onClick={() => void toggle('timing')}>
            {tc('subtitles', 'Timing')}
          </Button>
          <Button size="sm" icon={<Trash2 />} disabled={busy} onClick={onDelete}>
            {t('Delete')}
          </Button>
        </span>
      </div>
      {open === 'edit' && <TrackFieldsForm value={fields} onChange={(p) => setFields((f) => ({ ...f, ...p }))} />}
      {open === 'timing' && (
        <>
          <div className="subs-shift" role="group" aria-label={t('Move every line')}>
            {[-5, -1, -0.1].map((d) => (
              <Button key={d} size="sm" onClick={() => move(d)} aria-label={tn(-d, '{n} seconds earlier', '{n} seconds earlier')}>
                −{num(-d)}
              </Button>
            ))}
            <output aria-live="polite">
              {t('{n} s', { n: `${shift > 0 ? '+' : shift < 0 ? '−' : ''}${Math.abs(shift).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })}` })}
            </output>
            {[0.1, 1, 5].map((d) => (
              <Button key={d} size="sm" onClick={() => move(d)} aria-label={tn(d, '{n} seconds later', '{n} seconds later')}>
                +{num(d)}
              </Button>
            ))}
          </div>
          {first && (
            <p className="pub-hint">
              <T
                text="First line “{text}”: {from} → <b>{to}</b>. This changes it for everyone."
                tags={{ b: (x) => <b>{x}</b> }}
                vars={{ text: cueText(first).replace(/\n/g, ' ').slice(0, 60), from: clock(first.start), to: clock(Math.max(0, first.start + shift)) }}
              />
            </p>
          )}
        </>
      )}
      {open && (
        <div className="subs-item-tools">
          <Button size="sm" variant="primary" loading={busy || reading} disabled={open === 'timing' && !shift} onClick={() => void save()}>
            {t('Publish the change')} · {qort(fee, 2)}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(null)}>
            {t('Cancel')}
          </Button>
        </div>
      )}
    </li>
  );
}
