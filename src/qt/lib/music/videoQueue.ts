// Music videos in their order: found by words, and what plays after the one that is open. Pure, so it
// can be tested on its own.
import { musicGenreName, musicGenreNameEn, type MusicGenre } from './genres.ts';
import { foundIn } from './library.ts';
import { artistKey } from './text.ts';
import type { MusicVideo } from './types.ts';
import { artistOfTitle } from './videoTitle.ts';

export const videoKeyOf = (v: { name: string; metadataId: string }): string =>
  `${v.name.toLowerCase()}/${v.metadataId}`;

/** Those that have all of the words in their title, channel, kind of music or description, the best first. */
export const searchVideos = (
  videos: readonly MusicVideo[],
  kinds: ReadonlyMap<string, readonly MusicGenre[]> | null,
  words: string
): MusicVideo[] =>
  foundIn(
    videos,
    words,
    ({ v, about }) => [
      v.title,
      v.name,
      about.replace(/https?:\S+|<[^>]*>/g, ' '),
    ],
    // The kinds are read a moment after the list.
    ({ v }) => (kinds?.get(videoKeyOf(v)) ?? []).flatMap((g) => [musicGenreName(g), musicGenreNameEn(g)]).join(' ')
  );

/** So many go on after a video that was not opened from a list. */
const MOST = 100;

/** Those most like a video: its artist's first, then its kind of music, then its channel's; the newest of each first. */
export function likeThis(
  here: { name: string; metadataId: string; title: string },
  all: readonly MusicVideo[],
  kindsOf: (key: string) => readonly MusicGenre[]
): MusicVideo[] {
  const key = videoKeyOf(here);
  const channel = here.name.toLowerCase();
  const artist = artistOfTitle(here.title, here.name) ?? artistKey(here.name);
  const kinds = kindsOf(key);
  return all
    .filter(({ v }) => videoKeyOf(v) !== key)
    .map((video, i) => {
      const { v } = video;
      const same =
        (artistOfTitle(v.title, v.name) ?? artistKey(v.name)) === artist
          ? 4
          : 0;
      const kind = kindsOf(videoKeyOf(v)).some((g) => kinds.includes(g))
        ? 2
        : 0;
      return {
        video,
        i,
        like: same + kind + (v.name.toLowerCase() === channel ? 1 : 0),
      };
    })
    .sort((a, b) => b.like - a.like || a.i - b.i)
    .slice(0, MOST)
    .map((x) => x.video);
}

/** A list with fewer others than this goes on with videos like the one that is open. */
const FEW = 10;
/** What plays after the videos of its list: those like it, when they are few. */
export const goOnWith = (
  after: readonly MusicVideo[],
  like: () => readonly MusicVideo[]
): MusicVideo[] => {
  if (after.length >= FEW) return [];
  const has = new Set(after.map(({ v }) => videoKeyOf(v)));
  return like().filter(({ v }) => !has.has(videoKeyOf(v)));
};

/** What plays after `here`, round to the one before it. All of them when it is not in the list. */
export function afterThis<T>(list: readonly T[], at: number): T[] {
  return at < 0 ? [...list] : [...list.slice(at + 1), ...list.slice(0, at)];
}

/** The same with `to` in the place of `from`, and nowhere else. */
export const inPlaceOf = (
  keys: readonly string[],
  from: string,
  to: string
): string[] =>
  keys.flatMap((k) => (k === from ? to : k === to ? [] : k));

/** The same in any order; `first` stays the first. */
export function mixed(
  keys: readonly string[],
  first: string,
  random: () => number = Math.random
): string[] {
  const rest = keys.filter((k) => k !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const n = Math.floor(random() * (i + 1));
    [rest[i], rest[n]] = [rest[n], rest[i]];
  }
  return keys.includes(first) ? [first, ...rest] : rest;
}
