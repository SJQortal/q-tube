// What the music player plays, in the order it plays: plain values, a new queue at every change,
// so it can be tested on its own (scripts/test-music-queue.mjs).
import { keptSongs } from './keys.ts';
import type { Song } from './types.ts';

export type Repeat = 'off' | 'all' | 'one';

export interface QueueItem {
  /** Its own number: the same song can be in the queue twice. */
  id: number;
  song: Song;
  /** Where the list it came from has it: the order that comes back when shuffle is turned off. */
  place: number;
  /** Put here with Play next: it comes before the rest of the list. */
  added?: boolean;
}

export interface Queue {
  items: readonly QueueItem[];
  /** The one that plays; -1 with no songs. */
  at: number;
  shuffle: boolean;
  repeat: Repeat;
  /** The songs again in the order they go round in next, once the last one plays (withRound). */
  round?: readonly QueueItem[];
}

/** More than this many songs of a list are not taken along. */
const QUEUE_MAX = 5000;
/** The songs kept on the device: those around the one that plays. */
const KEEP_BEFORE = 50;
const KEEP_AFTER = 400;

type Random = () => number;
let ids = 0;

export const emptyQueue = (of?: Pick<Queue, 'shuffle' | 'repeat'>): Queue => ({
  items: [],
  at: -1,
  shuffle: of?.shuffle ?? false,
  repeat: of?.repeat ?? 'off',
});
export const itemNow = (q: Queue): QueueItem | null => q.items[q.at] ?? null;
export const songNow = (q: Queue): Song | null => itemNow(q)?.song ?? null;

function mixed<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Mixed, with one the node has first (if any): it starts at once, and the next ones arrive meanwhile. */
function mixedReady(items: readonly QueueItem[], random: Random): QueueItem[] {
  const out = mixed(items, random);
  const i = out.findIndex((x) => x.song.onNode);
  if (i > 0) out.unshift(...out.splice(i, 1));
  return out;
}

/** The songs of a list, from the one at `start` on; shuffled with no `start`, from any of them. */
export function queueOf(
  songs: readonly Song[],
  start: number | null,
  mode: Pick<Queue, 'shuffle' | 'repeat'>,
  random: Random = Math.random
): Queue {
  if (!songs.length) return emptyQueue(mode);
  const from = Math.min(Math.max(0, start ?? 0), songs.length - 1);
  // Of a longer list, a part that has the chosen song in it.
  const cut = Math.min(
    Math.max(0, from - KEEP_BEFORE),
    Math.max(0, songs.length - QUEUE_MAX)
  );
  const items = songs
    .slice(cut, cut + QUEUE_MAX)
    .map((song, i): QueueItem => ({ id: ++ids, song, place: i }));
  const { shuffle, repeat } = mode;
  if (!shuffle) return { items, at: from - cut, shuffle, repeat };
  if (start === null)
    return { items: mixedReady(items, random), at: 0, shuffle, repeat };
  const [first] = items.splice(from - cut, 1);
  return {
    items: [first, ...mixedReady(items, random)],
    at: 0,
    shuffle,
    repeat,
  };
}

/** Where the songs put in by hand after the one that plays end. */
function addedEnd(q: Queue): number {
  let i = q.at + 1;
  while (q.items[i]?.added) i++;
  return i;
}

/** Right after the song that plays. */
export function withNext(q: Queue, songs: readonly Song[]): Queue {
  if (!songs.length) return q;
  if (!q.items.length) return queueOf(songs, 0, q);
  // Shuffle turned off later, they stay behind the song they were put behind.
  const place = q.items[q.at]?.place ?? 0;
  const items = [...q.items];
  items.splice(
    q.at + 1,
    0,
    ...songs
      .slice(0, QUEUE_MAX)
      .map((song): QueueItem => ({ id: ++ids, song, place, added: true }))
  );
  return { ...q, items };
}
/** After all the others: they play last, also once shuffle is turned off. */
export function withLast(q: Queue, songs: readonly Song[]): Queue {
  if (!songs.length) return q;
  if (!q.items.length) return queueOf(songs, 0, q);
  const end = q.items.reduce((most, x) => Math.max(most, x.place), 0) + 1;
  return {
    ...q,
    items: [
      ...q.items,
      ...songs
        .slice(0, QUEUE_MAX)
        .map((song, i): QueueItem => ({ id: ++ids, song, place: end + i })),
    ],
  };
}

export function withShuffle(
  q: Queue,
  on: boolean,
  random: Random = Math.random
): Queue {
  const now = itemNow(q);
  if (on === q.shuffle || !now) return { ...q, shuffle: on };
  const end = addedEnd(q);
  const added = q.items.slice(q.at + 1, end);
  const rest = [...q.items.slice(0, q.at), ...q.items.slice(end)];
  if (on)
    return {
      ...q,
      shuffle: true,
      items: [now, ...added, ...mixedReady(rest, random)],
      at: 0,
    };
  // Those put in by hand and played already go with the song they came after. When one of them plays
  // now, that song and the ones before it have played too.
  const played = (x: QueueItem) =>
    x.place < now.place || (now.added === true && x.place === now.place);
  const before = rest.filter(played);
  const after = rest.filter((x) => !played(x));
  const byPlace = (a: QueueItem, b: QueueItem) =>
    a.place - b.place || Number(a.added ?? false) - Number(b.added ?? false);
  before.sort(byPlace);
  after.sort(byPlace);
  return {
    ...q,
    shuffle: false,
    items: [...before, now, ...added, ...after],
    at: before.length,
  };
}

/** `id` goes to the place `to` of the list; the song that plays stays the same. */
export function withMoved(q: Queue, id: number, to: number): Queue {
  const from = q.items.findIndex((x) => x.id === id);
  if (from < 0) return q;
  const now = itemNow(q);
  const items = [...q.items];
  const [x] = items.splice(from, 1);
  const i = Math.min(Math.max(0, to), items.length);
  // Among those put in with Play next it is one of them.
  const added = Boolean(items[i]?.added) || (x.added && i < addedEnd(q));
  items.splice(i, 0, added === Boolean(x.added) ? x : { ...x, added });
  return { ...q, items, at: items.findIndex((y) => y.id === now?.id) };
}

/** Without the songs that `gone` names. When the one that plays goes, the next one takes its place. */
export function without(q: Queue, gone: (x: QueueItem) => boolean): Queue {
  const items = q.items.filter((x) => !gone(x));
  if (items.length === q.items.length) return q;
  if (!items.length) return emptyQueue(q);
  const before = q.items.slice(0, q.at).filter((x) => !gone(x)).length;
  return { ...q, items, at: Math.min(before, items.length - 1) };
}
/** Only what has played, and what plays. */
export const withoutNext = (q: Queue): Queue =>
  q.at + 1 < q.items.length ? { ...q, items: q.items.slice(0, q.at + 1) } : q;

/**
 * One song on; null at the end. `ended`: the song played to its end (Repeat this song then plays
 * it again; the Next button goes on all the same).
 */
export function stepOn(
  q: Queue,
  ended: boolean,
  random: Random = Math.random
): Queue | null {
  if (!q.items.length) return null;
  if (ended && q.repeat === 'one') return q;
  if (q.at + 1 < q.items.length) return { ...q, at: q.at + 1 };
  if (q.repeat === 'off') return null;
  if (!q.shuffle || q.items.length < 3) return { ...q, at: 0 };
  const { round, ...rest } = withRound(q, random);
  return { ...rest, items: round!, at: 0 };
}
/** The last song plays, and after it they all come again in another order. */
const isAtRound = (q: Queue): boolean =>
  q.shuffle &&
  q.repeat === 'all' &&
  q.items.length >= 3 &&
  q.at === q.items.length - 1;
/** The next round, when it is known and still of the same songs. */
function roundOf(q: Queue): readonly QueueItem[] | null {
  if (!isAtRound(q) || q.round?.length !== q.items.length) return null;
  const has = new Set(q.items);
  return q.round.every((x) => has.has(x)) ? q.round : null;
}
/**
 * With Shuffle and Repeat all, the last song knows the next round already, so that its first song can
 * be fetched ahead. The same queue when it is not at its end, or knows it.
 */
export function withRound(q: Queue, random: Random = Math.random): Queue {
  if (!isAtRound(q) || roundOf(q)) return q;
  // Not first the song that plays now.
  const last = q.items[q.at];
  const [first, ...rest] = mixedReady(
    q.items.filter((x) => x !== last),
    random
  );
  return { ...q, round: [first, ...mixed([...rest, last], random)] };
}
/** One song back; null at the start (with Repeat all: the last one). */
export function stepBack(q: Queue): Queue | null {
  if (q.at > 0) return { ...q, at: q.at - 1 };
  return q.repeat === 'all' && q.items.length > 1
    ? { ...q, at: q.items.length - 1 }
    : null;
}
export function atItem(q: Queue, id: number): Queue {
  const at = q.items.findIndex((x) => x.id === id);
  return at < 0 ? q : { ...q, at };
}
/** The songs that come after the one that plays, at most `n`. */
export const comingUp = (q: Queue, n: number): Song[] => {
  if (q.repeat === 'one') return [];
  const next = q.items.slice(q.at + 1, q.at + 1 + n);
  if (next.length < n && q.repeat === 'all' && !q.shuffle)
    next.push(...q.items.slice(0, Math.min(q.at, n - next.length)));
  // (The one that plays now can be the second of the next round.)
  const round = roundOf(q);
  if (round) next.push(...round.filter((x) => x !== q.items[q.at]).slice(0, n));
  return next.map((x) => x.song);
};

/** What is kept on the device: the songs around the one that plays. */
export function toKeep(q: Queue): Omit<Queue, 'items' | 'round'> & {
  items: Omit<QueueItem, 'id'>[];
} {
  const from = Math.max(0, q.at - KEEP_BEFORE);
  return {
    shuffle: q.shuffle,
    repeat: q.repeat,
    at: q.at < 0 ? -1 : q.at - from,
    items: q.items
      .slice(from, q.at + 1 + KEEP_AFTER)
      .map(({ song, place, added }) => ({
        song,
        place,
        ...(added ? { added } : {}),
      })),
  };
}
/** What was kept, read with care: it may be of another version. Null when it is no queue. */
export function fromKept(raw: unknown): Queue | null {
  const r = raw as { [K in keyof Queue]?: unknown } | null;
  if (!r || typeof r !== 'object' || !Array.isArray(r.items)) return null;
  let at = typeof r.at === 'number' ? r.at : 0;
  const items: QueueItem[] = [];
  r.items.slice(0, QUEUE_MAX).forEach((x: unknown, i) => {
    const y = x as Partial<QueueItem> | null;
    const [song] = keptSongs([y?.song]);
    if (song)
      items.push({
        id: ++ids,
        song,
        place: typeof y?.place === 'number' ? y.place : i,
        ...(y?.added === true ? { added: true } : {}),
      });
    else if (i < (r.at as number)) at--;
  });
  if (!items.length) return null;
  return {
    items,
    at: Math.min(Math.max(0, Math.trunc(at) || 0), items.length - 1),
    shuffle: r.shuffle === true,
    repeat: r.repeat === 'all' || r.repeat === 'one' ? r.repeat : 'off',
  };
}
