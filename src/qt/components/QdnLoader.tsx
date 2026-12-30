import clsx from 'clsx';
import { Film, RadioTower } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { tc } from '../lib/i18n.ts';
import { useNodeLoadsWhole, useNodeStreams } from '../lib/nodeStreams';
import { peersLine } from '../lib/peers.ts';
import { waitWords } from '../lib/startWait.ts';
import { useSettings, type UiTheme } from '../lib/store';
import { useStartWait } from '../lib/useStartWait.ts';
import { usePeerList } from '../lib/usePeerList';
import { hasWaitGame } from '../lib/waitGame.ts';
import { BlocksGame } from './BlocksGame';
import { PeerPanel } from './PeerPanel';

/**
 * What the player shows until a video starts, drawn in the current look's own style
 * (styles/loading.css): how many seconds are left (or how many pieces, when it is later than that),
 * and cells that fill in until then. A video that
 * needs all of its pieces first counts these (lib/startWait.ts), and a node that does not stream
 * shows how much of the file is here. Lite has a small game instead of the cells on such a node, or
 * where it was chosen (lib/waitGame.ts).
 */
export interface QdnLoaderProps {
  /** The address of the video; null while its page still looks for it. */
  src: string | null;
  /** It broke off, and goes on when the node has all of it. */
  whole?: boolean;
  /** It starts further in: 0-1 of its length, null where that is not known (startsFrom in lib/startWait.ts). */
  from?: number | null;
  /** The place where it was left is still being looked up. */
  unread?: boolean;
  /** It plays by itself once it can. */
  auto?: boolean;
  /** What to say on a node that does not stream, all along and with nothing but how much is here. */
  fetching?: string;
  /** It is an episode of only sound, and called that. */
  sound?: boolean;
  /** With the number of peers it comes from, on a node that streams. Not in the small player, which hides this screen. */
  withPeers?: boolean;
}

/** How many cells each look draws and in which order they fill. */
const LAYOUT: Record<
  UiTheme,
  { min: number; max: number; order: 'line' | 'scatter' }
> = {
  lite: { min: 1, max: 96, order: 'scatter' }, // a grid of squares
  hub30: { min: 144, max: 144, order: 'scatter' }, // 16 × 9 tiles over the frame
  hub20: { min: 1, max: 32, order: 'line' }, // two rows of dots
  black: { min: 12, max: 60, order: 'line' }, // ticks round a dial
  white: { min: 1, max: 96, order: 'scatter' }, // a grid of squares
};

/** A fixed shuffle: rank[i] is when cell i fills. The same count gives the same order. */
function scatter(n: number): number[] {
  let seed = (n * 2654435761) >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rank = new Array<number>(n);
  order.forEach((cell, k) => (rank[cell] = k));
  return rank;
}

/** At most this many cells animate in at a time. */
const ANIMATED = 24;

export function QdnLoader({ src, whole, from, unread, auto = true, fetching, sound = false, withPeers = true }: QdnLoaderProps) {
  const ui = useSettings((s) => s.ui);
  const look: UiTheme = ui in LAYOUT ? ui : 'lite';
  const lay = LAYOUT[look];
  // The game over a red line takes the place of the squares.
  const loadsWhole = useNodeLoadsWhole();
  const hasGame = useSettings((s) => hasWaitGame(s.waitGame, loadsWhole)) && look === 'lite';
  const streams = useNodeStreams();
  let w = useStartWait(src, { whole, from, unread });
  if (!streams && fetching && w.phase !== 'connect') {
    const progress = w.progress || null;
    w = { ...w, phase: 'fetch', progress, percent: progress && Math.floor(progress * 100), have: null, need: null };
  }
  const words = waitWords(w, auto, fetching, sound);
  const known = w.progress != null;
  const frac = w.progress ?? 0;
  // The icon in place of the seconds: a mast while the node looks and fetches, a film once it is here.
  const here = w.phase === 'build' || w.phase === 'ready';

  const peers = usePeerList(
    src,
    streams && withPeers && !here && w.phase !== 'connect' && w.phase !== 'blocked'
  );

  // A cell for each piece when all of them are needed; as many as ever on the way to the start.
  const n = hasGame
    ? 0
    : w.need != null && !w.timed
      ? Math.min(lay.max, Math.max(lay.min, w.need))
      : lay.max;
  const lit = frac >= 1 ? n : Math.floor(frac * n);
  const rank = useMemo(
    () => (lay.order === 'scatter' ? scatter(n) : null),
    [lay.order, n]
  );

  // Cells that came in since the last update arrive one after another over
  // about a second instead of all at once. Only the newest few animate, so a
  // big jump (or opening a half-loaded video) stays cheap: the rest just show.
  const [batch, setBatch] = useState({ from: 0, to: 0 });
  if (batch.to !== lit) setBatch({ from: Math.min(batch.to, lit), to: lit });
  const first = Math.max(batch.from, lit - ANIMATED);
  const span = batch.to - first;
  const spread = Math.min(1100, span * 45);

  const cells = Array.from({ length: n }, (_, i) => {
    const k = rank ? rank[i] : i;
    const on = k < lit;
    const style: Record<string, string> = {};
    if (look === 'black') style['--a'] = `${(i * 360) / n}deg`;
    if (on && span > 0 && k >= first) {
      style['--d'] = `${Math.round(((k - first) / span) * spread)}ms`;
    }
    return (
      <i
        key={i}
        className={on ? (k < lit - ANIMATED ? 'on still' : 'on') : undefined}
        style={style as CSSProperties}
      />
    );
  });

  const pct = known ? Math.floor(frac * 100) : null;
  const meter = {
    role: 'progressbar',
    'aria-label': streams
      ? sound
        ? tc('name of a progress bar', 'Until the episode starts')
        : tc('name of a progress bar', 'Until the video starts')
      : sound
        ? tc('name of a progress bar', 'Episode download')
        : tc('name of a progress bar', 'Video download'),
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': pct ?? undefined,
    'aria-valuetext':
      [w.percent != null ? `${w.percent}%` : words.time && words.sentence, words.more]
        .filter(Boolean)
        .join(', ') || undefined,
  } as const;

  const line = (text: string) => (
    <>
      <p className="qdl-status" aria-hidden>
        {text}
      </p>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic>
        {words.spoken}
      </p>
    </>
  );
  const centre = words.time ? (
    <span className="qdl-num">
      {words.time[0]}
      <small>{words.time[1]}</small>
    </span>
  ) : (
    <span className="qdl-num">
      {here ? <Film className="qdl-icon" /> : <RadioTower className="qdl-icon" />}
    </span>
  );
  // These looks have no number of their own to put it in.
  const share = !streams && (look === 'white' || look === 'lite') && known ? <b>{pct}%</b> : null;
  const more = (
    <>
      {(share || words.more) && (
        <p className="qdl-meta" aria-hidden>
          {share}
          {words.more && <span>{words.more}</span>}
        </p>
      )}
      {peers.list && (
        <button
          type="button"
          className="qdl-peers"
          onClick={peers.open}
          aria-haspopup="dialog"
          aria-expanded={peers.isOpen}
        >
          {peersLine(peers.list)}
        </button>
      )}
    </>
  );

  return (
    <div
      className={clsx('qdl', `qdl-${look}`, hasGame && 'qdl-game', !streams && 'qdl-whole')}
      data-phase={here ? 'build' : w.phase}
      data-known={known}
      data-late={(w.phase === 'start' || w.phase === 'whole') && !words.time}
      style={{ ['--cols' as string]: Math.min(n, look === 'white' || look === 'lite' ? 24 : 16) }}
    >
      {look === 'hub30' && (
        <>
          <div className="qdl-scrim" />
          <div className="qdl-tiles" aria-hidden>
            {cells}
          </div>
          <div className="qdl-sweep" aria-hidden />
          <div className="qdl-vignette" aria-hidden />
          <div className="qdl-center">
            <div className="qdl-orb" {...meter}>
              <span className="qdl-halo" />
              <svg className="qdl-ring" viewBox="0 0 100 100" aria-hidden>
                <circle className="track" cx="50" cy="50" r="48" />
                <circle
                  className={pct ? 'fill' : 'fill none'}
                  cx="50"
                  cy="50"
                  r="48"
                  pathLength={100}
                  strokeDasharray="100 100"
                  strokeDashoffset={100 - (pct ?? 0)}
                />
              </svg>
              <span className="qdl-comet" />
              {centre}
            </div>
            {line(words.line)}
            {more}
          </div>
        </>
      )}

      {look === 'hub20' && (
        <>
          <div className="qdl-scrim" />
          <div className="qdl-center">
            <div className="qdl-orb" {...meter}>
              <svg className="qdl-ring" viewBox="22 22 44 44" aria-hidden>
                <circle className="track" cx="44" cy="44" r="20.2" />
                <circle
                  className="fill"
                  cx="44"
                  cy="44"
                  r="20.2"
                  pathLength={100}
                  strokeDasharray="100 100"
                  strokeDashoffset={100 - (pct ?? 0)}
                />
              </svg>
              {words.time && centre}
            </div>
            {line(words.line)}
            <div className="qdl-dots" aria-hidden>
              {cells}
            </div>
            {more}
          </div>
        </>
      )}

      {look === 'black' && (
        <>
          <div className="qdl-scrim" />
          <div className="qdl-center">
            <div className="qdl-dial" {...meter}>
              {cells}
              <span className="qdl-orbit" aria-hidden />
              {centre}
            </div>
            {line(words.line)}
            {more}
          </div>
        </>
      )}

      {hasGame && (
        <>
          <div className="qdl-scrim" />
          <div className="qdl-center">
            <div className="qdl-words">
              {line(words.sentence)}
              {more}
            </div>
            <BlocksGame still={peers.isOpen} />
            <div className="qdl-line" {...meter}>
              <i style={{ transform: `scaleX(${frac})` }} />
            </div>
          </div>
        </>
      )}

      {(look === 'white' || look === 'lite') && !hasGame && (
        <>
          <div className="qdl-scrim" />
          <div className="qdl-center">
            {line(words.sentence)}
            <div className="qdl-grid" {...meter}>
              {cells}
            </div>
            {more}
          </div>
        </>
      )}
      {peers.list && peers.isOpen && (
        <PeerPanel
          src={src}
          peers={peers.list}
          sound={sound}
          onClose={peers.close}
        />
      )}
    </div>
  );
}
