// Music's Picked for you and Your artists: made on this device, of the songs you played and liked
// there. Pure, so it can be tested on its own (scripts/test-personal.mjs).
import { daily } from '../personal.ts';
import type { MusicGenre } from './genres.ts';
import { artistKey, folded } from './text.ts';
import type { Artist, Song } from './types.ts';

/** How much you like each, 0 to 1. */
export interface SongTaste {
  /** By their artistKey. */
  artists: ReadonlyMap<string, number>;
  genres: ReadonlyMap<MusicGenre, number>;
}

/** After so many other songs one counts half. */
const PLAYED_HALF = 25;
const LIKED_HALF = 100;
/** A like, beside the song played last. */
const LIKE = 0.7;

const ofMost = <K>(counts: Map<K, number>): Map<K, number> => {
  const most = Math.max(...counts.values());
  return new Map([...counts].map(([k, n]) => [k, n / most]));
};

/** From the songs you played and those you liked, both with the last one first. */
export function songTaste(
  played: readonly Song[],
  liked: readonly Song[]
): SongTaste {
  const artists = new Map<string, number>();
  const genres = new Map<MusicGenre, number>();
  const add = (songs: readonly Song[], weight: number, half: number) =>
    songs.forEach((s, i) => {
      const n = weight * 0.5 ** (i / half);
      if (s.artist) {
        const key = artistKey(s.artist);
        artists.set(key, (artists.get(key) ?? 0) + n);
      }
      // (Songs of "Other" have nothing in common.)
      for (const g of s.genres)
        if (g !== 'other') genres.set(g, (genres.get(g) ?? 0) + n);
    });
  add(played, 1, PLAYED_HALF);
  add(liked, LIKE, LIKED_HALF);
  return { artists: ofMost(artists), genres: ofMost(genres) };
}

/** The artists of the songs you played and liked, the one you like most first. */
export const yourArtists = (
  artists: readonly Artist[],
  taste: SongTaste
): Artist[] =>
  artists
    .filter((a) => taste.artists.has(a.key))
    .sort((a, b) => taste.artists.get(b.key)! - taste.artists.get(a.key)!);

/** The same song however often it was published. */
const sameSong = (s: Song): string =>
  `${folded(s.title) || s.title}\n${s.artist ? artistKey(s.artist) : s.name.toLowerCase()}`;

const GENRE = 0.6;
/** What another day changes. */
const LUCK = 0.5;
/** So many of one artist at most. */
const OF_ONE = 3;

/**
 * Songs of your artists and of the genres you play that you have not played or liked, at most
 * `most`: others each day.
 */
export function pickSongs(
  songs: readonly Song[],
  taste: SongTaste,
  known: readonly Song[],
  now: number,
  most: number
): Song[] {
  const heard = new Set(known.map(sameSong));
  const scored = songs.flatMap((song) => {
    const artist = song.artist
      ? (taste.artists.get(artistKey(song.artist)) ?? 0)
      : 0;
    const genre = Math.max(
      0,
      ...song.genres.map((g) => taste.genres.get(g) ?? 0)
    );
    return (artist || genre) && !heard.has(sameSong(song))
      ? [{ song, score: artist + GENRE * genre + LUCK * daily(song.key, now) }]
      : [];
  });
  const of = new Map<string, number>();
  const out: Song[] = [];
  for (const { song } of scored.sort((a, b) => b.score - a.score)) {
    const by = song.artist ? artistKey(song.artist) : `\n${song.name}`;
    const n = of.get(by) ?? 0;
    if (n >= OF_ONE) continue;
    of.set(by, n + 1);
    if (out.push(song) === most) break;
  }
  return out;
}
