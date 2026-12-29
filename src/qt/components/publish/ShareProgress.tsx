// How far sharing on Q-Share is: while it is sent, after the videos, and once it is done.
import clsx from 'clsx';
import { AlertTriangle, Check, Files, FolderHeart } from 'lucide-react';
import { HOST } from '../../lib/core';
import { t, tc, tn } from '../../lib/i18n.ts';
import { resourceKey } from '../../lib/publishVideo';
import {
  shareCollectionTarget,
  sourceTarget,
  type SourceTarget,
} from '../../lib/sources/links';
import '../../styles/publish-share.css';
import { OpenInSource } from '../SourceLink';
import {
  isCollected,
  isShareBegun,
  isShareDone,
  isShared,
  type PlannedShare,
  type ShareState,
} from './shareSend';
import { slowOkHint, useSlowOk } from './slowOk';

type State = 'wait' | 'busy' | 'done' | 'failed';

/** How much of the request in flight went through, by size; null until Hub says anything of it. */
function fractionOf(s: ShareState): number | null {
  if (!s.pending.some((k) => s.statuses[k])) return null;
  const sizes = new Map(
    s.plan.shares.flatMap((x) =>
      x.parts.map((r) => [resourceKey(r), r.file?.size ?? 1])
    )
  );
  let done = 0;
  let all = 0;
  for (const k of s.pending) {
    const size = sizes.get(k) ?? 1000;
    const st = s.statuses[k];
    all += size;
    if (st?.processed) done += size;
    else if (st?.totalChunks) done += (0.95 * size * st.chunks) / st.totalChunks;
  }
  return done / all;
}

function stateOf(s: ShareState, x: PlannedShare): { state: State; text: string } {
  const all = [...x.parts, x.document];
  if (all.every((r) => isShared(s, r)))
    return { state: 'done', text: tc('on Q-Share', 'Shared') };
  const why = all.map((r) => s.failed[resourceKey(r)]).find(Boolean);
  if (why) return { state: 'failed', text: why };
  const files = x.parts.filter((r) => r.service === 'FILE');
  const sent = files.filter((r) => isShared(s, r)).length;
  const busy = all.some((r) => s.pending.includes(resourceKey(r)));
  if (!s.busy) return { state: 'failed', text: tc('on Q-Share', 'Not shared yet') };
  return files.length && (sent || busy)
    ? {
        state: 'busy',
        text: tn(files.length, '{done} of {n} file sent', '{done} of {n} files sent', { done: sent }),
      }
    : { state: 'wait', text: t('Waiting…') };
}

function Row({
  cover,
  title,
  state,
  text,
  to,
}: {
  cover: string | null | 'collection';
  title: string;
  state: State;
  text: string;
  to?: SourceTarget | null;
}) {
  return (
    <li className={clsx('pub-result', state)}>
      {cover && cover !== 'collection' ? (
        <img className="pub-share-cover" src={cover} alt="" />
      ) : (
        <span className="pub-share-cover" aria-hidden="true">
          {cover ? <FolderHeart /> : <Files />}
        </span>
      )}
      <div className="pub-result-text">
        <span className="pub-result-title">{title}</span>
        <span className="pub-result-state">
          {state === 'done' && <Check aria-hidden="true" />}
          {state === 'failed' && <AlertTriangle aria-hidden="true" />}
          {text}
        </span>
      </div>
      {to && state === 'done' && <OpenInSource to={to} />}
    </li>
  );
}

/** Said as "Open in Q-Share": it can be an album, an episode or a video. */
function shareTarget(name: string, identifier: string): SourceTarget | null {
  const to = sourceTarget({ source: 'qshare', name, identifier });
  return to && { ...to, opens: 'title' };
}

function ShareList({ share, links }: { share: ShareState; links?: boolean }) {
  const { name, shares, collection } = share.plan;
  const key =
    collection &&
    resourceKey({ service: 'DOCUMENT', name, identifier: collection.identifier });
  const why = key && share.failed[key];
  return (
    <ul className="pub-results">
      {shares.map((x) => (
        <Row
          key={x.identifier}
          cover={x.cover}
          title={x.title}
          {...stateOf(share, x)}
          to={links ? shareTarget(name, x.identifier) : null}
        />
      ))}
      {collection && (
        <Row
          cover="collection"
          title={t('Collection “{title}”', { title: collection.title })}
          {...(isCollected(share)
            ? {
                state: 'done' as const,
                text: tn(shares.length, '{n} share added', '{n} shares added'),
              }
            : why
              ? { state: 'failed' as const, text: why }
              : share.busy
                ? { state: 'wait' as const, text: tc('when it is sent', 'After the shares') }
                : { state: 'failed' as const, text: tc('the collection', 'Not updated') })}
          to={
            links
              ? shareCollectionTarget({ name, identifier: collection.identifier })
              : null
          }
        />
      )}
    </ul>
  );
}

/** While it is sent. */
export function ShareProgressView({ share }: { share: ShareState }) {
  const fraction = fractionOf(share);
  const started = fraction !== null;
  const percent = started ? Math.floor(100 * fraction) : null;
  const { at, of } = share.batch;
  const sending = share.busy === 'sending';
  const slow = useSlowOk(sending && !started, share.pending);
  const step = t('Sharing on Q-Share');
  return (
    <div className="pub-progress">
      <div className="pub-progress-head">
        <p className="pub-step">
          {of > 1 ? t('{step} (part {part} of {parts})', { step, part: at + 1, parts: of }) : step}
        </p>
        <p className="pub-progress-title" aria-live="polite">
          {share.busy === 'room'
            ? t('Waiting for the network to confirm earlier transactions — about a minute…')
            : !sending
              ? t('Getting ready…')
              : percent === null
                ? t('Waiting for your OK in {host}', { host: HOST })
                : percent >= 100
                  ? t('Almost done')
                  : t('Sharing… {percent}%', { percent })}
        </p>
        <div
          className={clsx('pub-bar lg', !started && 'indeterminate')}
          role="progressbar"
          aria-label={step}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? undefined}
          aria-valuetext={percent === null ? t('Waiting for confirmation') : `${percent}%`}
        >
          <span style={{ width: `${percent ?? 0}%` }} />
        </div>
        <p className="pub-hint">
          {started
            ? t('Keep Q-Tube open until it finishes. Big files take a while.')
            : of > 1
              ? t('It is all on Q-Tube. {host} asks again for each part that goes to Q-Share.', { host: HOST })
              : t('It is all on Q-Tube. {host} asks once more, for Q-Share.', { host: HOST })}
        </p>
        {slow && (
          <p className="pub-hint pub-slow-ok" role="status">
            {slowOkHint()}
          </p>
        )}
      </div>
      <ShareList share={share} />
    </div>
  );
}

/** Under what is said of the videos, once they are done. */
export function ShareDone({
  share,
  published,
  onRetry,
}: {
  share: ShareState;
  /** All of it is on Q-Tube: until then nothing goes to Q-Share. */
  published: boolean;
  onRetry: () => void;
}) {
  const done = isShareDone(share);
  return (
    <section className="pub-shared-too" aria-label="Q-Share">
      <h3>{t('On Q-Share')}</h3>
      {!published ? (
        <p className="pub-hint">
          {t('It is shared there once all of it is on Q-Tube.')}
        </p>
      ) : (
        <>
          {!done && (
            <p className="pub-hint">
              {isShareBegun(share)
                ? t('Not everything is shared yet. Trying again sends only what is missing.')
                : t('Nothing is shared there yet.')}
            </p>
          )}
          <ShareList share={share} links />
          {!done && (
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              {share.unsure.length ? t('Check again') : t('Share on Q-Share')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
