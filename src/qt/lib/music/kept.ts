// Liked songs and the ones played last, on this device only. Each is kept whole, so that it shows
// and plays before the list of all songs is there. Small: the player uses it from the start.
import { create } from 'zustand';
import { idb } from '../core';
import { useSettings } from '../store';
import type { Song } from './types.ts';

const LIKED = 'music-liked-v1';
const RECENT = 'music-recent-v1';
const LIKED_MAX = 5000;
const RECENT_MAX = 100;

interface Kept {
  /** The last liked first. */
  liked: readonly Song[];
  /** The last played first. */
  recent: readonly Song[];
  /** Both were read from this device. */
  ready: boolean;
}
export const useKept = create<Kept>(() => ({
  liked: [],
  recent: [],
  ready: false,
}));

/** Only what is a song: the store may be of another version. */
export function keptSongs(raw: unknown): Song[] {
  if (!Array.isArray(raw)) return [];
  const text = (x: unknown) => typeof x === 'string' && x !== '';
  return raw.filter(
    (s): s is Song =>
      Boolean(s) &&
      typeof s === 'object' &&
      text(s.key) &&
      text(s.service) &&
      text(s.name) &&
      text(s.identifier) &&
      text(s.title) &&
      Array.isArray(s.genres)
  );
}

async function read(): Promise<void> {
  const [liked, recent] = await Promise.all([
    idb.get<unknown>(LIKED),
    idb.get<unknown>(RECENT),
  ]);
  useKept.setState({
    liked: keptSongs(liked),
    recent: keptSongs(recent),
    ready: true,
  });
}
/** Changes run one after another, on what is kept now: another tab may have changed it. */
let turn: Promise<unknown> = read();

let waiting = 0;

type Change = (songs: readonly Song[]) => readonly Song[];
function change(what: 'liked' | 'recent', by: Change): void {
  // At once on screen; the kept list a moment later.
  if (useKept.getState().ready)
    useKept.setState((s) => ({ [what]: by(s[what]) }));
  const key = what === 'liked' ? LIKED : RECENT;
  waiting++;
  turn = turn.then(async () => {
    const kept = await idb.get<unknown>(key);
    // Storage that does not work: what is on screen is all there is.
    const next = by(
      kept === undefined ? useKept.getState()[what] : keptSongs(kept)
    );
    // With another change to come, the screen is ahead of this one.
    if (!--waiting) useKept.setState({ [what]: next });
    await idb.set(key, next);
  });
}

const put =
  (song: Song, max: number): Change =>
  (songs) =>
    songs[0]?.key === song.key
      ? songs
      : [song, ...songs.filter((s) => s.key !== song.key)].slice(0, max);
const drop =
  (key: string): Change =>
  (songs) =>
    songs.filter((s) => s.key !== key);

export const isLiked = (key: string): boolean =>
  useKept.getState().liked.some((s) => s.key === key);

let index: { of: readonly Song[]; keys: ReadonlySet<string> } = {
  of: [],
  keys: new Set(),
};
const likedKeys = (liked: readonly Song[]): ReadonlySet<string> => {
  if (index.of !== liked)
    index = { of: liked, keys: new Set(liked.map((s) => s.key)) };
  return index.keys;
};
/** Whether this song is liked: cheap enough for every row of a long list. */
export const useIsLiked = (key: string | null | undefined): boolean =>
  useKept((s) => Boolean(key) && likedKeys(s.liked).has(key!));

/** Likes it, or takes the like back; true when it is liked now. */
export function toggleLiked(song: Song): boolean {
  const on = !isLiked(song.key);
  change('liked', on ? put(song, LIKED_MAX) : drop(song.key));
  return on;
}

/** It plays now: the first of Recently played, unless the watch history is off in Settings. */
export function notePlayed(song: Song): void {
  if (useSettings.getState().keepHistory)
    change('recent', put(song, RECENT_MAX));
}
export const forgetPlayed = (key: string): void => change('recent', drop(key));
export const clearPlayed = (): void => change('recent', () => []);
