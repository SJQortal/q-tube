// The publish window while publishing, and once it is done. Publishing is one request, confirmed
// once in Qortal Hub: each video file, then its listing (the details people see on Q-Tube), its
// subtitles, then the playlist. On a public node with a large file it takes two: step 1 sends the
// video files, step 2 the listings of the videos that went through.
import clsx from 'clsx';
import { AlertTriangle, Captions, Check, ListVideo, Play } from 'lucide-react';
import { HOST } from '../../lib/core';
import { listed, msg, t, tc, tn, tr } from '../../lib/i18n.ts';
import {
  playlistKey,
  resourceKey,
  type PlannedVideo,
  type ResourceStatus,
} from '../../lib/publishVideo';
import { isUp, LISTING_REMOVED, REMOVAL_UNSURE, summaryOf, type SendState } from './sendState';
import { slowOkHint, useSlowOk } from './slowOk';

type Stage = {
  text: string;
  fraction: number | null;
  state: 'wait' | 'busy' | 'done' | 'failed';
};

const fractionOf = (s: ResourceStatus | undefined) =>
  !s
    ? 0
    : s.processed
      ? 1
      : s.totalChunks > 0
        ? (0.95 * s.chunks) / s.totalChunks
        : 0;

/** This request's progress, by size, or null before Hub reports anything for it. */
function stepFraction(send: SendState): number | null {
  if (!send.pending.some((k) => send.statuses[k])) return null;
  const weights = new Map<string, number>();
  // Listings, subtitles and the playlist weigh their text: next to a video, next to nothing.
  const textSize = (data64?: string) => Math.max(((data64?.length ?? 0) * 3) / 4, 1);
  for (const v of send.plan.videos) {
    weights.set(resourceKey(v.video), Math.max(v.video.file?.size ?? 0, 1));
    weights.set(resourceKey(v.document), textSize(v.document.data64));
    for (const r of v.subtitles) weights.set(resourceKey(r), textSize(r.data64));
  }
  let done = 0;
  let all = 0;
  for (const k of send.pending) {
    const w = weights.get(k) ?? 1;
    all += w;
    done += w * fractionOf(send.statuses[k]);
  }
  return all ? done / all : null;
}

function stageOf(send: SendState, v: PlannedVideo, started: boolean): Stage {
  const fk = resourceKey(v.video);
  const dk = resourceKey(v.document);
  if (isUp(send, dk) && isUp(send, fk))
    return { text: t('Published'), fraction: 1, state: 'done' };
  // The listing went through without its file (Hub goes on after a failure): trying again sends
  // the file, and this row shows its progress then.
  if (isUp(send, dk) && !(send.sending && send.pending.includes(fk))) {
    // Hub's reason, such as the node being out of space, tells what to fix before trying again.
    const why = send.failed[fk];
    return {
      text: send.unsure.includes(fk)
        ? t('Listing published · no answer yet for its file')
        : why && why !== t('Not published')
          ? t('Listing published · its file did not go through: {why}', { why })
          : t('Listing published · its file did not go through'),
      fraction: null,
      state: 'failed',
    };
  }
  const removal = send.failed[dk];
  if ((removal === LISTING_REMOVED || removal === REMOVAL_UNSURE) && !(send.sending && send.pending.includes(dk)))
    return { text: tr(removal), fraction: null, state: 'failed' };
  if (send.failed[fk]) {
    if (send.unsure.includes(fk))
      return {
        text: t('No answer yet: it may still be sending'),
        fraction: null,
        state: 'failed',
      };
    return { text: send.failed[fk], fraction: null, state: 'failed' };
  }
  const fs = send.statuses[fk];
  if (isUp(send, fk)) {
    // Step 2: the listing.
    if (send.failed[dk])
      return {
        text: send.unsure.includes(dk)
          ? t('File sent · no answer yet for its listing')
          : t('File sent · its listing was not published'),
        fraction: null,
        state: 'failed',
      };
    const ds = send.statuses[dk];
    if (send.sending && send.pending.includes(dk)) {
      if (ds)
        return {
          text: t('Publishing its listing…'),
          fraction: 0.98,
          state: 'busy',
        };
      return {
        text: started ? t('File sent · listing waits its turn') : t('File sent'),
        fraction: 0.96,
        state: 'busy',
      };
    }
    if (send.sending || send.checking)
      return { text: t('File sent · listing next'), fraction: 0.96, state: 'busy' };
    return {
      text: t('File sent · its listing is not published yet'),
      fraction: null,
      state: 'failed',
    };
  }
  // Step 1: the file.
  if (send.sending && send.pending.includes(fk)) {
    if (fs?.retry)
      return {
        text: t('The node is busy, trying again…'),
        fraction: fractionOf(fs),
        state: 'busy',
      };
    if (fs && fs.totalChunks > 0 && fs.chunks >= fs.totalChunks)
      return { text: t('Finishing on your node…'), fraction: 0.95, state: 'busy' };
    if (fs && fs.totalChunks > 0)
      return {
        text: t('Publishing {percent}%', { percent: Math.floor((100 * fs.chunks) / fs.totalChunks) }),
        fraction: fractionOf(fs),
        state: 'busy',
      };
    return {
      text: started ? t('Waiting its turn…') : t('Waiting for your OK in {host}…', { host: HOST }),
      fraction: null,
      state: 'wait',
    };
  }
  if (send.sending || send.checking)
    return { text: t('Waiting…'), fraction: null, state: 'wait' };
  return { text: t('Not published'), fraction: null, state: 'failed' };
}

/** A service's word in a list of several kinds. */
const KINDS: [service: string, word: string][] = [
  ['VIDEO', msg('files')],
  ['DOCUMENT', msg('listings')],
  ['FILE', msg('subtitles')],
  ['PLAYLIST', msg('playlist')],
];

/**
 * What the request Hub asks about holds: "files, listings and playlist together" (or "the
 * listing" alone). Before it is known (no request yet), what the whole publish holds.
 */
function askText(send: SendState, inParts: boolean): string {
  const services = send.pending.length
    ? send.pending.map((k) => k.slice(0, k.indexOf('/')))
    : [
        'VIDEO',
        'DOCUMENT',
        ...(send.plan.videos.some((v) => v.subtitles.length) ? ['FILE'] : []),
        ...(send.plan.playlist ? ['PLAYLIST'] : []),
      ];
  const kinds = KINDS.filter(([s]) => services.includes(s));
  const host = HOST;
  if (kinds.length > 1) {
    // In English without the comma before "and".
    const things = listed(kinds.map(([, word]) => tr(word))).replace(', and ', ' and ');
    return inParts
      ? t('{host} shows the fee and asks you to confirm once for each part: {things} together.', { host, things })
      : t('{host} shows the fee and asks you to confirm once: {things} together.', { host, things });
  }
  const [service] = kinds[0] ?? KINDS[0];
  if (service === 'FILE') return t('{host} shows the fee and asks you to confirm the subtitles.', { host });
  if (service === 'PLAYLIST') return t('{host} shows the fee and asks you to confirm the playlist.', { host });
  const several = services.filter((s) => s === service).length > 1;
  if (service === 'DOCUMENT')
    return several
      ? t('{host} shows the fee and asks you to confirm the listings.', { host })
      : t('{host} shows the fee and asks you to confirm the listing.', { host });
  return several
    ? t('{host} shows the fee and asks you to confirm the video files.', { host })
    : t('{host} shows the fee and asks you to confirm the video file.', { host });
}

export function ProgressView({
  send,
  covers,
}: {
  send: SendState;
  covers: Record<string, string>;
}) {
  const fraction = stepFraction(send);
  const started = fraction != null;
  const pct = fraction == null ? null : Math.floor(fraction * 100);
  const together = send.oneRequest;
  const listings = !together && send.step === 2;
  const parts = send.batch && send.batch.of > 1 ? send.batch : null;
  const withPart = (step: string) => (parts ? t('{step} (part {part} of {parts})', { step, part: parts.at + 1, parts: parts.of }) : step);
  // Sent, and Hub has not shown its window yet: after a while, why that can take long.
  const slow = useSlowOk(send.sending && !send.checking && !send.waiting && !send.preparing && !started, send.pending);
  return (
    <div className="pub-progress">
      <div className="pub-progress-head">
        <p className="pub-step">
          {send.checking
            ? t('Checking QDN')
            : together
              ? withPart(t('Publishing'))
              : listings
                ? withPart(t('Step 2 of 2 — publish the listings'))
                : withPart(t('Step 1 of 2 — publish the video files'))}
        </p>
        <p className="pub-progress-title" aria-live="polite">
          {send.checking
            ? t('Looking for what already went through…')
            : send.waiting
              ? t('Waiting for the network to confirm earlier transactions — about a minute…')
              : send.preparing
                ? t('Getting the playlist ready…')
                : !send.sending
                  ? t('Getting ready…')
                  : !started
              ? t('Waiting for your OK in {host}', { host: HOST })
              : pct! >= 100
                ? t('Almost done')
                : together
                  ? t('Publishing… {percent}%', { percent: pct! })
                  : listings
                    ? t('Publishing the listings… {percent}%', { percent: pct! })
                    : t('Publishing the video files… {percent}%', { percent: pct! })}
        </p>
        <div
          className={clsx('pub-bar lg', !started && 'indeterminate')}
          role="progressbar"
          aria-label={together ? t('Publishing') : listings ? t('Publishing the listings') : t('Publishing the video files')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          aria-valuetext={
            pct == null
              ? send.checking
                ? t('Checking')
                : t('Waiting for confirmation')
              : `${pct}%`
          }
        >
          <span style={{ width: `${pct ?? 0}%` }} />
        </div>
        <p className="pub-hint">
          {send.checking
            ? t('Only what is not on QDN yet is sent again.')
            : together
              ? started
                ? parts && parts.at + 1 < parts.of
                  ? t('Keep Q-Tube open: the next part is sent from here once this one is done. Big videos take a while.')
                  : t('Keep Q-Tube open until it finishes. Big videos take a while.')
                : askText(send, Boolean(parts))
              : started
                ? listings
                  ? t('Almost there. Keep Q-Tube open until it finishes.')
                  : t('Keep Q-Tube open: the listings are published from here once the videos are up. Big videos take a while.')
                : listings
                  ? t('The video files are sent. {host} asks once more, for their listings: the title, description and thumbnail people see on Q-Tube.', { host: HOST })
                  : t('You publish through a public node, which may refuse large files, so {host} asks twice: first for the videos, then for the listings of those that went through.', { host: HOST })}
        </p>
        {slow && (
          <p className="pub-hint pub-slow-ok" role="status">
            {slowOkHint()}
          </p>
        )}
      </div>
      <ResultList send={send} covers={covers} started={started} />
    </div>
  );
}

function ResultList({
  send,
  covers,
  started,
  onWatch,
}: {
  send: SendState;
  covers: Record<string, string>;
  started: boolean;
  onWatch?: (metadataId: string) => void;
}) {
  const playlist = send.plan.playlist;
  const plKey = playlistKey(send.plan);
  const { uploaded, orphans, playlistUp, playlistOk, playlistWaits, subs } = summaryOf(send);
  const tracks = send.plan.videos.flatMap((v) => v.subtitles);
  const subsBusy = send.sending || send.checking;
  const subsState: Stage['state'] = subs.total && subs.sent === subs.total ? 'done' : subsBusy ? (subs.sent ? 'busy' : 'wait') : 'failed';
  const subsProblem = tracks.map((r) => send.failed[resourceKey(r)]).find(Boolean);
  const plState: Stage['state'] = send.failed[plKey]
    ? 'failed'
    : send.sending && send.pending.includes(plKey)
      ? send.statuses[plKey]
        ? 'busy'
        : 'wait'
      : (uploaded.length || orphans.length) && playlistOk
        ? 'done'
        : send.sending || send.checking
          ? 'wait'
          : 'failed';
  const plText = send.failed[plKey]
    ? send.unsure.includes(plKey)
      ? t('No answer yet')
      : send.failed[plKey]
    : plState === 'busy'
      ? tc('the playlist', 'Updating…')
      : plState === 'wait'
        ? playlistWaits
          ? tc('the playlist', 'Updated · waits for its videos')
          : send.oneRequest
            ? tc('when it is sent', 'With the videos')
            : send.step === 2 && send.sending
              ? tc('when it is sent', 'With the listings')
              : tc('when it is sent', 'After the videos')
        : plState === 'done'
          ? tc('the playlist', 'Updated')
          : playlistWaits
            ? tn(playlistWaits, 'Updated · one of its videos is not fully published yet', 'Updated · {n} of its videos are not fully published yet')
            : playlistUp
              ? tc('the playlist', 'Updated · some videos are not in it yet')
              : tc('the playlist', 'Not updated');
  return (
    <ul className="pub-results">
      {send.plan.videos.map((v) => {
        const st = stageOf(send, v, started);
        return (
          <li key={v.identifier} className={clsx('pub-result', st.state)}>
            <img
              className="pub-result-thumb"
              src={covers[v.identifier]}
              alt=""
            />
            <div className="pub-result-text">
              <span className="pub-result-title">{v.title}</span>
              <span className="pub-result-state">
                {st.state === 'done' && <Check aria-hidden="true" />}
                {st.state === 'failed' && <AlertTriangle aria-hidden="true" />}
                {st.text}
              </span>
              {st.state === 'busy' && (
                <span className="pub-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.round((st.fraction ?? 0) * 100)}%`,
                    }}
                  />
                </span>
              )}
            </div>
            {onWatch && st.state === 'done' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onWatch(v.metadataId)}
                aria-label={t('Watch {title}', { title: v.title })}
              >
                <Play aria-hidden="true" />
                {tc('verb', 'Watch')}
              </button>
            )}
          </li>
        );
      })}
      {playlist && (
        <li className={clsx('pub-result', plState)}>
          <span className="pub-result-thumb icon" aria-hidden="true">
            <ListVideo />
          </span>
          <div className="pub-result-text">
            <span className="pub-result-title">
              {t('Playlist “{title}”', { title: playlist.title })}
            </span>
            <span className="pub-result-state">
              {plState === 'done' && <Check aria-hidden="true" />}
              {plState === 'failed' && <AlertTriangle aria-hidden="true" />}
              {plText}
            </span>
          </div>
        </li>
      )}
      {tracks.length > 0 && (
        <li className={clsx('pub-result', subsState)}>
          <span className="pub-result-thumb icon" aria-hidden="true">
            <Captions />
          </span>
          <div className="pub-result-text">
            <span className="pub-result-title">
              {tracks.length === 1 ? tracks[0].title : tn(tracks.length, '{n} subtitle file', '{n} subtitle files')}
            </span>
            <span className="pub-result-state">
              {subsState === 'done' && <Check aria-hidden="true" />}
              {subsState === 'failed' && <AlertTriangle aria-hidden="true" />}
              {subsState === 'done'
                ? tc('the subtitles', 'Published')
                : subsState === 'failed'
                  ? `${subs.sent ? t('{done} of {total} published', { done: subs.sent, total: tracks.length }) : tc('the subtitles', 'Not published')}${subsProblem ? ` · ${subsProblem}` : ''}`
                  : send.sending && subs.sent && (send.oneRequest || send.step === 2)
                    ? t('{done} of {total} published', { done: subs.sent, total: tracks.length })
                    : send.oneRequest
                      ? tc('when they are sent', 'With their videos')
                      : tc('when they are sent', 'After the listings')}
            </span>
          </div>
        </li>
      )}
    </ul>
  );
}

export function DoneView({
  send,
  covers,
  onWatch,
  onRetry,
  onRemove,
  removing,
}: {
  send: SendState;
  covers: Record<string, string>;
  onWatch: (metadataId: string) => void;
  onRetry: () => void;
  /** Removes the listings published without their file. */
  onRemove: () => void;
  removing: boolean;
}) {
  const s = summaryOf(send);
  const total = s.total;
  const published = s.listed.length;
  const filesMissing = total - s.uploaded.length;
  const single = total === 1 && s.complete ? send.plan.videos[0] : null;
  const n = s.unlisted.length;
  const o = s.orphans.length;
  // Everything is up but some subtitles.
  const onlySubs = !s.complete && !n && !o && !s.unsure && published === total && s.playlistOk;
  // Every video is up, the playlist is not: trying again sends it, not listings.
  const pl = send.plan.playlist;
  const addLabel = pl?.kind === 'existing' ? t('Add to the playlist') : t('Publish the playlist');
  const onlyPlaylistText = () => {
    const vars = { title: pl?.title ?? '', button: addLabel };
    if (s.subs.sent < s.subs.total)
      return total === 1
        ? t('The video is on Q-Tube, but the playlist “{title}” does not list it yet. {button} sends it, and the subtitles that did not go through.', vars)
        : t('The videos are on Q-Tube, but the playlist “{title}” does not list them yet. {button} sends it, and the subtitles that did not go through.', vars);
    return total === 1
      ? t('The video is on Q-Tube, but the playlist “{title}” does not list it yet. {button} sends just the playlist.', vars)
      : t('The videos are on Q-Tube, but the playlist “{title}” does not list them yet. {button} sends just the playlist.', vars);
  };
  return (
    <div className="pub-done">
      <div
        className={clsx('pub-done-icon', !s.complete && 'warn')}
        aria-hidden="true"
      >
        {s.complete ? <Check /> : <AlertTriangle />}
      </div>
      <p className="pub-done-title">
        {s.complete
          ? total === 1
            ? t('Your video is published')
            : tn(total, '{n} video published', '{n} videos published')
          : onlySubs
            ? t('Published without all subtitles')
            : s.onlyPlaylist
            ? pl?.kind === 'existing'
              ? t('Published, not added to the playlist')
              : t('Published without the playlist')
            : published === 0
            ? n
              ? t('Not listed yet')
              : o === total
                ? o === 1
                  ? t('The video file did not go through')
                  : t('The video files did not go through')
                : t('Not published')
            : t('{done} of {total} published', { done: published, total })}
      </p>
      <p className="pub-hint">
        {s.complete
          ? total === 1
            ? t('It can take a minute or two before others see it. Keep Qortal running so others can fetch it from you.')
            : t('It can take a minute or two before others see them. Keep Qortal running so others can fetch them from you.')
          : onlySubs
            ? tn(
                s.subs.total,
                '{sent} of {n} subtitle files went through. Try again here, or add them later from the video: More → Subtitles.',
                '{sent} of {n} subtitle files went through. Try again here, or add them later from the video: More → Subtitles.',
                { sent: s.subs.sent }
              )
            : s.unsure
            ? t('{host} did not answer in time, so some parts may still be publishing. Wait a few minutes, then check again: what is already on QDN is not sent twice.', { host: HOST })
            : o === 1
            ? t('The listing of “{title}” is published, but its video file did not go through: it shows on Q-Tube and does not play. Try again sends only the file, under the same identifier.', { title: s.orphans[0].title })
            : o
            ? tn(
                o,
                '{n} listing is published, but its video file did not go through: it shows on Q-Tube and does not play. Try again sends only the file, under the same identifier.',
                '{n} listings are published, but their video files did not go through: they show on Q-Tube and do not play. Try again sends only the files, under the same identifiers.'
              )
            : s.stopped.length
            ? t('Publishing was stopped after some parts went through. They are on QDN without their data, so they show on Q-Tube and do not open until Try again sends them again, under the same identifiers.')
            : s.onlyPlaylist
            ? onlyPlaylistText()
            : n
              ? tn(
                  n,
                  'A video file is sent, but nobody sees it on Q-Tube until its listing is published.',
                  '{n} video files are sent, but nobody sees them on Q-Tube until their listings are published.'
                )
              : t('Some parts did not go through. Try again: what is already up is not sent twice.')}
      </p>
      {single ? (
        <figure className="pub-done-card">
          <img src={covers[single.identifier]} alt="" />
          <figcaption>{single.title}</figcaption>
        </figure>
      ) : (
        <ResultList send={send} covers={covers} started onWatch={onWatch} />
      )}
      {!s.complete && (
        <button type="button" className="btn btn-primary" onClick={onRetry} disabled={removing}>
          {s.unsure
            ? t('Check again')
            : onlySubs
              ? t('Publish the subtitles')
              : s.onlyPlaylist
              ? addLabel
              : filesMissing === 0 && n
              ? t('Publish the listings')
              : t('Try again')}
        </button>
      )}
      {o > 0 && !s.unsure && (
        <button type="button" className="btn" onClick={onRemove} disabled={removing}>
          {o === 1 ? t('Remove the listing') : t('Remove the listings')}
        </button>
      )}
    </div>
  );
}
