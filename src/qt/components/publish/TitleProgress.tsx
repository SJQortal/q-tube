// A movie, TV series or trailer publish as it goes (per window and request), and how far it got.
// "Published" shows only once every resource went through.
import clsx from 'clsx';
import { AlertTriangle, Check } from 'lucide-react';
import { HOST } from '../../lib/core';
import { t, tc, tn } from '../../lib/i18n.ts';
import { bodySize, orphanListings, type TitlePlan, type TitleRunResult, type TitleStep } from '../../lib/publishTitle';
import { resourceKey, type PublishResource, type ResourceStatus } from '../../lib/publishVideo';
import { slowOkHint, useSlowOk } from './slowOk';

/** Rows shown before the list is summed up (a series can have a thousand episodes). */
const ROWS = 60;

const fractionOf = (s: ResourceStatus | undefined) => (!s ? 0 : s.processed ? 1 : s.totalChunks > 0 ? (0.95 * s.chunks) / s.totalChunks : 0);
const weightOf = (r: PublishResource | undefined) => Math.max(r ? bodySize(r) : 0, 1);

/** How far the request in flight is, by size; null before Hub reports anything for it. */
function requestFraction(plan: TitlePlan, step: TitleStep, statuses: Record<string, ResourceStatus>): number | null {
  if (!step.keys.some((k) => statuses[k])) return null;
  const byKey = new Map((plan.resources ?? []).map((r) => [resourceKey(r), r]));
  let done = 0;
  let all = 0;
  for (const k of step.keys) {
    const w = weightOf(byKey.get(k));
    all += w;
    done += w * fractionOf(statuses[k]);
  }
  return all ? done / all : null;
}

export type RowState = 'wait' | 'busy' | 'done' | 'failed' | 'skipped';

export function TitleProgress({
  plan,
  step,
  statuses,
  result,
  landed,
  checking,
}: {
  plan: TitlePlan;
  /** The request in flight (null before the first one). */
  step: TitleStep | null;
  statuses: Record<string, ResourceStatus>;
  /** Set once the run ended. */
  result: TitleRunResult | null;
  /** What went through so far. */
  landed: Set<string>;
  /** Looking on QDN for what Hub did not answer for, before anything is sent again. */
  checking?: boolean;
}) {
  const resources = plan.resources ?? [];
  const fraction = step && !result ? requestFraction(plan, step, statuses) : null;
  const pct = fraction == null ? null : Math.floor(fraction * 100);
  /** "Publishing (window 2 of 3), part 1 of 2": where it is in all there is to send. */
  const withPlace = (what: string) => {
    if (!step) return what;
    const group = { step: what, window: step.window + 1, windows: step.windows };
    const part = { part: step.request + 1, parts: step.requests };
    if (step.windows > 1)
      return step.requests > 1
        ? tc('window: a group of episodes', '{step} (window {window} of {windows}), part {part} of {parts}', { ...group, ...part })
        : tc('window: a group of episodes', '{step} (window {window} of {windows})', group);
    return step.requests > 1 ? t('{step}, part {part} of {parts}', { step: what, ...part }) : what;
  };
  // Before the first request, as planned.
  const together = step ? step.oneRequest : !plan.twoSteps;
  const files = !together && step?.step !== 2;
  const trailer = plan.kind === 'trailer';
  const planned = new Set(resources.map(resourceKey));
  // Sent, and Hub has not shown its window yet: after a while, why that can take long.
  const slow = useSlowOk(Boolean(step && !step.waiting && !result && !checking && pct == null), step);
  // Listings that went through while their file did not (Hub goes on after a failure).
  const orphans = result ? orphanListings(plan, landed) : [];
  const orphanKeys = new Set(orphans.map(resourceKey));
  const more = step ? step.request + 1 < step.requests || step.window + 1 < step.windows : (plan.confirmations ?? 1) > 1;

  const stateOf = (r: PublishResource, k: string): { state: RowState; text: string } => {
    if (orphanKeys.has(k)) return { state: 'done', text: t('Sent · its file did not go through') };
    // "Published" only once all of it is: a file shows on Q-Tube through its listing.
    if (landed.has(k)) return { state: 'done', text: result?.ok ? t('Published') : r.service === 'VIDEO' ? t('File sent') : t('Sent') };
    if (result) {
      const why = result.failed[k];
      if (why) return { state: 'failed', text: why };
      const file = resourceKey({ ...r, service: 'VIDEO', identifier: r.identifier.replace(/_metadata$/, '') });
      const fileMissing = r.service === 'DOCUMENT' && planned.has(file) && !landed.has(file);
      return { state: 'skipped', text: fileMissing && result.failed[file] && !result.unsure.includes(file) && !result.cancelled ? t('Not sent: its file did not go through') : t('Not sent yet') };
    }
    if (step?.keys.includes(k)) {
      const s = statuses[k];
      if (step.waiting) return { state: 'wait', text: t('Waiting for the network') };
      if (!s) return { state: 'wait', text: t('Waiting for your OK in {host}', { host: HOST }) };
      return { state: 'busy', text: s.processed ? t('Sent') : `${Math.floor(fractionOf(s) * 100)}%` };
    }
    return { state: 'wait', text: t('Waiting') };
  };

  const rows = resources.map((r) => {
    const k = resourceKey(r);
    return { k, label: plan.labels?.[k] ?? r.identifier, ...stateOf(r, k) };
  });
  // Problems first, so they are never cut off; in a list too long to show, then what is being sent
  // now; then the rest in sending order.
  const now = new Set(rows.length > ROWS && step && !result ? step.keys : []);
  const rank = (r: (typeof rows)[number]) => (r.state === 'failed' ? 0 : now.has(r.k) ? 1 : 2);
  const ordered = [0, 1, 2].flatMap((n) => rows.filter((r) => rank(r) === n));
  const shown = ordered.slice(0, ROWS);
  const done = rows.filter((r) => r.state === 'done').length;

  return (
    <div className="pub-progress pub-tprogress">
      <div className="pub-progress-head">
        {result ? (
          <>
            <p className="pub-step">{result.ok ? t('Done') : result.cancelled ? t('Stopped') : t('Not everything went through')}</p>
            <p className="pub-progress-title" aria-live="polite">
              {result.ok ? t('Published') : t('{done} of {total} went through', { done, total: rows.length })}
            </p>
            <p className="pub-hint">
              {result.ok
                ? t('Others may need a minute or two to see it.')
                : result.unsure.length
                  ? t('{host} did not answer in time and may still be publishing. Wait a few minutes, then press Check again: what is on QDN by then is not sent again.', { host: HOST })
                  : orphans.length
                    ? tn(
                        orphans.length,
                        'A listing is published, but its video file did not go through: it shows on Q-Tube and does not play. Try again sends only what has not gone through, under the same identifiers, so nothing is published twice.',
                        '{n} listings are published, but their video files did not go through: they show on Q-Tube and do not play. Try again sends only what has not gone through, under the same identifiers, so nothing is published twice.'
                      )
                    : result.takenBack.length
                      ? t('Publishing was stopped after some parts went through. They are on QDN without their data until Try again sends them again, under the same identifiers.')
                      : t('Try again sends only what has not gone through, under the same identifiers, so nothing is published twice.')}
            </p>
          </>
        ) : checking ? (
          <>
            <p className="pub-step">{t('Checking QDN')}</p>
            <p className="pub-progress-title" aria-live="polite">
              {t('Looking for what already went through…')}
            </p>
            <div className="pub-bar lg indeterminate" role="progressbar" aria-label={t('Checking QDN')} aria-valuetext={t('Checking')}>
              <span />
            </div>
            <p className="pub-hint">{t('Only what is not on QDN yet is sent again.')}</p>
          </>
        ) : (
          <>
            <p className="pub-step">
              {trailer
                ? t('Trailer')
                : together
                  ? withPlace(t('Publishing'))
                  : files
                    ? withPlace(t('Step 1 of 2 — publish the video files'))
                    : withPlace(t('Step 2 of 2 — publish the listings'))}
            </p>
            <p className="pub-progress-title" aria-live="polite">
              {!step
                ? t('Getting ready…')
                : step.waiting
                  ? t('Waiting for the network to confirm earlier transactions — about a minute…')
                  : pct == null
                    ? t('Waiting for your OK in {host}', { host: HOST })
                    : pct >= 100
                      ? t('Almost done')
                      : trailer
                        ? t('Publishing the trailer… {percent}%', { percent: pct })
                        : together
                          ? t('Publishing… {percent}%', { percent: pct })
                          : files
                            ? t('Publishing the video files… {percent}%', { percent: pct })
                            : t('Publishing the listings… {percent}%', { percent: pct })}
            </p>
            <div
              className={clsx('pub-bar lg', pct == null && 'indeterminate')}
              role="progressbar"
              aria-label={trailer ? t('Publishing the trailer') : together ? t('Publishing') : files ? t('Publishing the video files') : t('Publishing the listings')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct ?? undefined}
              aria-valuetext={pct == null ? t('Waiting for confirmation') : `${pct}%`}
            >
              <span style={{ width: `${pct ?? 0}%` }} />
            </div>
            <p className="pub-hint">
              {together && !trailer
                ? more
                  ? t('Keep Q-Tube open: the next part is sent from here once this one is done, and {host} asks again for it.', { host: HOST })
                  : t('Keep Q-Tube open until it finishes. Big files take a while.')
                : files && !trailer
                  ? t('Keep Q-Tube open: the listings are published from here once the files are sent. {host} asks again for them.', { host: HOST })
                  : t('Almost there. Keep Q-Tube open until it finishes.')}
            </p>
            {slow && (
              <p className="pub-hint pub-slow-ok" role="status">
                {slowOkHint()}
              </p>
            )}
          </>
        )}
      </div>
      <ul className="pub-tlist">
        {shown.map((r) => (
          <li key={r.k} className={clsx('pub-tlist-row', r.state)}>
            <span className="pub-tlist-icon" aria-hidden="true">
              {r.state === 'done' ? <Check /> : r.state === 'failed' ? <AlertTriangle /> : r.state === 'busy' ? <span className="spinner" /> : <span className="dot" />}
            </span>
            <span className="pub-tlist-label">{r.label}</span>
            <span className="pub-tlist-state">{r.text}</span>
          </li>
        ))}
        {ordered.length > shown.length && <li className="pub-tlist-more">{tn(ordered.length - shown.length, 'and {n} more', 'and {n} more')}</li>}
      </ul>
    </div>
  );
}
