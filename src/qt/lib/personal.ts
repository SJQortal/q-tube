// What Music, Podcasts, Movies and TV Series show of what you played and watched on this device: what
// you saw last, and titles like it. Pure (no page, no storage), so it can be tested on its own
// (scripts/test-personal.mjs). Nothing of it is published or sent to the node.
import {
  isDismissed,
  isWatchComplete,
  watchKey,
  type Dismissed,
  type WatchedEntry,
} from './watched.ts';

const DAY = 86_400_000;

/** A steady number in [0, 1) for a text: the same all day, different tomorrow. */
export function daily(text: string, now: number): number {
  const s = `${text}|${Math.floor(now / DAY)}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Up to here (s) a video was only looked into: as for Continue watching. */
const LOOK = 10;
type Seen = Pick<WatchedEntry, 'position' | 'duration'>;

export const isFinished = (h: Seen): boolean =>
  h.position > LOOK && isWatchComplete(h.position, h.duration ?? 0);

/** From this share on, or after so many seconds, you know what it is. */
const SOME_SHARE = 0.25;
const SOME_SECONDS = 10 * 60;
/** Enough of it was seen to go by it. */
export const isKnown = (h: Seen): boolean =>
  h.position >= SOME_SECONDS ||
  (h.position > LOOK && h.position >= (h.duration || Infinity) * SOME_SHARE);

/**
 * What `is` says yes to of your watch history, the last seen first; not what you only looked into,
 * nor what you took off the row and did not watch since.
 */
export function lastSeen<H extends WatchedEntry>(
  history: readonly H[] | undefined,
  dismissed: Dismissed,
  is: (h: H) => boolean
): H[] {
  return (history ?? [])
    .filter(
      (h) =>
        h.position > LOOK &&
        !isDismissed(dismissed, watchKey(h.name, h.metadataId), h.watchedAt) &&
        is(h)
    )
    .sort((a, b) => b.watchedAt - a.watchedAt);
}

/** How much two titles have in common by their genres, 0 to 1. */
export function alike(a: readonly number[], b: readonly number[]): number {
  if (!a.length || !b.length) return 0;
  return a.filter((id) => b.includes(id)).length / Math.max(a.length, b.length);
}

/** At least this much in common. */
const ALIKE = 0.5;
/**
 * Those of `titles` most like one with these genres. Many are as much like it as each other: these
 * are in another order each day.
 */
export function titlesLike<T>(
  genres: readonly number[],
  titles: readonly T[],
  genresOf: (x: T) => readonly number[],
  keyOf: (x: T) => string,
  now: number
): T[] {
  return titles
    .map((x) => ({ x, like: alike(genres, genresOf(x)) }))
    .filter(({ like }) => like >= ALIKE)
    .map(({ x, like }) => ({ x, score: like + daily(keyOf(x), now) / 4 }))
    .sort((a, b) => b.score - a.score)
    .map(({ x }) => x);
}
