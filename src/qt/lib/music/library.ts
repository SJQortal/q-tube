// What the pages of Music show, made from the lists the node gave: without speech, hidden channels
// and repeats, with its artists and genres, and its search. Pure, so it can be tested on its own.
import { isHiddenName } from '../hiddenNames.ts';
import { locale } from '../i18n.ts';
import {
  MUSIC_GENRES,
  musicGenreName,
  musicGenreNameEn,
  type MusicGenre,
} from './genres.ts';
import { artistKey, folded } from './text.ts';
import type { Album, AlbumTracks, Artist, MusicFile, Song } from './types.ts';

export interface MusicLibrary {
  /** Songs of Ear-Bump and Q-Music, the newest first, each once. */
  songs: readonly Song[];
  /** Shares of Q-Share, the newest first. */
  albums: readonly Album[];
  /** Tracks of the albums read so far on this device. */
  tracks: readonly Song[];
  /** The one with the most songs first. */
  artists: readonly Artist[];
  /** The genres that have something, in their fixed order. */
  genres: readonly { genre: MusicGenre; songs: number; albums: number }[];
  /** Every song and track by its key, also those left out as repeats. */
  byKey: ReadonlyMap<string, Song>;
  albumsByKey: ReadonlyMap<string, Album>;
}

export const EMPTY_LIBRARY: MusicLibrary = {
  songs: [],
  albums: [],
  tracks: [],
  artists: [],
  genres: [],
  byKey: new Map(),
  albumsByKey: new Map(),
};

/** artistKey of each name, made once: they are all looked at again whenever a list changes. */
const artistKeys = new Map<string, string>();
function keyOfArtist(name: string): string {
  let key = artistKeys.get(name);
  if (key === undefined) artistKeys.set(name, (key = artistKey(name)));
  return key;
}

/** Titles that many different songs of one artist have. */
const COMMON =
  /^(intro|outro|interlude|skit|untitled|prelude|bonus|track|song)( \w{1,3})?$/;

/** The same for a song published again; a song without an artist is only compared within its publisher. */
function makeRepeatKey(s: Song): string {
  // Its identifier has only the beginning of its title: it can be any song that begins like that.
  if (s.bare) return s.key;
  const title = folded(s.title) || s.title;
  const by = s.artist ? keyOfArtist(s.artist) : `\n${s.name.toLowerCase()}`;
  return `${title}\n${by}${COMMON.test(title) ? `\n${s.size}` : ''}`;
}
/** Made once for each: all songs are compared again whenever a list changes. */
const repeatKeys = new WeakMap<Song, string>();
function repeatKey(s: Song): string {
  let key = repeatKeys.get(s);
  if (key === undefined) repeatKeys.set(s, (key = makeRepeatKey(s)));
  return key;
}

/** Two numbers of one album are two songs, also with the same title. (A share counts its files: that says nothing.) */
const areParts = (a: Song, b: Song): boolean =>
  Boolean(a.track && b.track && a.track !== b.track) &&
  !a.albumKey &&
  !b.albumKey &&
  folded(a.album ?? '') === folded(b.album ?? '');

/**
 * Each song once: the first in the list stays, with the genres another one of them has. Parts of an
 * album that share a title have their number after it.
 */
export function withoutRepeats(songs: readonly Song[]): Song[] {
  /** The places in `out` of the songs with one key: more than one only for the parts of an album. */
  const at = new Map<string, number[]>();
  const parts = new Set<number[]>();
  const out: Song[] = [];
  for (const s of songs) {
    const key = repeatKey(s);
    const same = at.get(key);
    const i = same?.find((n) => !areParts(out[n], s));
    if (i === undefined) {
      if (same) {
        same.push(out.length);
        parts.add(same);
      } else at.set(key, [out.length]);
      out.push(s);
    } else if (!out[i].genres.length && s.genres.length)
      out[i] = { ...out[i], genres: s.genres };
  }
  for (const list of parts)
    for (const n of list)
      out[n] = { ...out[n], title: `${out[n].title} (${out[n].track})` };
  return out;
}

const newestFirst = (a: { created: number }, b: { created: number }) =>
  b.created - a.created;

/** Albums with the artist their tracks gave, by their document: the same object as long as it is the same. */
const named = new WeakMap<AlbumTracks, { of: Album; album: Album }>();
/** The artist of an album whose title does not say, when all of its tracks are of one. */
function withArtist(a: Album, tracks: AlbumTracks | undefined): Album {
  if (a.artist || !tracks?.tracks.length) return a;
  const had = named.get(tracks);
  if (had?.of === a) return had.album;
  const album = artistFrom(a, tracks);
  named.set(tracks, { of: a, album });
  return album;
}
function artistFrom(a: Album, tracks: AlbumTracks): Album {
  const first = tracks.tracks[0].artist;
  if (
    !first ||
    tracks.tracks.some(
      (t) => !t.artist || keyOfArtist(t.artist) !== keyOfArtist(first)
    )
  )
    return a;
  return { ...a, artist: first };
}

function artistsOf(songs: readonly Song[], albums: readonly Album[]): Artist[] {
  const all = new Map<
    string,
    {
      names: Map<string, number>;
      songs: number;
      albums: number;
      cover: MusicFile | null;
      at: number;
    }
  >();
  const of = (name: string) => {
    const key = keyOfArtist(name);
    let a = all.get(key);
    if (!a)
      all.set(
        key,
        (a = { names: new Map(), songs: 0, albums: 0, cover: null, at: 0 })
      );
    a.names.set(name, (a.names.get(name) ?? 0) + 1);
    return a;
  };
  for (const s of songs) {
    if (!s.artist) continue;
    const a = of(s.artist);
    a.songs++;
    // A track's picture is its album's, often with others on it: only when there is no other.
    const at = s.albumKey ? 0 : s.created;
    if (s.cover && (!a.cover || at > a.at)) {
      a.cover = s.cover;
      a.at = at;
    }
  }
  for (const album of albums) if (album.artist) of(album.artist).albums++;
  return [...all]
    .map(([key, a]) => ({
      key,
      // Without a guest where there is one: the shorter of two written as often.
      name: [...a.names].sort(
        (x, y) => y[1] - x[1] || x[0].length - y[0].length
      )[0][0],
      songs: a.songs,
      albums: a.albums,
      cover: a.cover,
    }))
    .sort(
      (a, b) =>
        b.songs + b.albums - (a.songs + a.albums) ||
        a.name.localeCompare(b.name)
    );
}

export interface MusicLists {
  songs: readonly Song[];
  albums: readonly Album[];
  /** Read documents of albums, by album key. */
  read: ReadonlyMap<string, AlbumTracks>;
  /** Hidden channels (../hiddenNames.ts). */
  hidden: ReadonlySet<string>;
}

export function buildLibrary({
  songs: allSongs,
  albums: allAlbums,
  read,
  hidden,
}: MusicLists): MusicLibrary {
  const shown = allSongs
    .filter((s) => !s.talk && !isHiddenName(hidden, s.name))
    .sort(newestFirst);
  const songs = withoutRepeats(shown);
  const seen = new Set<string>();
  const albums: Album[] = [];
  const tracks: Song[] = [];
  for (const a of [...allAlbums].sort(newestFirst)) {
    if (isHiddenName(hidden, a.name)) continue;
    const doc = read.get(a.key);
    // An archive, a video: nothing in it can be played here.
    if (doc && !doc.tracks.length) continue;
    const album = withArtist(a, doc);
    const same = `${folded(album.title)}\n${album.artist ? keyOfArtist(album.artist) : ''}\n${a.name.toLowerCase()}`;
    if (seen.has(same)) continue;
    seen.add(same);
    albums.push(album);
    if (doc)
      for (const t of doc.tracks)
        if (!isHiddenName(hidden, t.name)) tracks.push(t);
  }
  const byKey = new Map<string, Song>();
  for (const s of [...tracks, ...shown, ...songs]) byKey.set(s.key, s);
  const count = new Map(
    MUSIC_GENRES.map((g) => [g, { genre: g, songs: 0, albums: 0 }])
  );
  for (const s of songs) for (const g of s.genres) count.get(g)!.songs++;
  for (const a of albums) for (const g of a.genres) count.get(g)!.albums++;
  return {
    songs,
    albums,
    tracks,
    artists: artistsOf([...songs, ...tracks], albums),
    genres: [...count.values()].filter((g) => g.songs || g.albums),
    byKey,
    albumsByKey: new Map(albums.map((a) => [a.key, a])),
  };
}

// ---------------------------------------------------------------- parts of it

export const songsOfGenre = (lib: MusicLibrary, genre: MusicGenre): Song[] =>
  lib.songs.filter((s) => s.genres.includes(genre));
export const albumsOfGenre = (lib: MusicLibrary, genre: MusicGenre): Album[] =>
  lib.albums.filter((a) => a.genres.includes(genre));

/** An artist's songs, the newest first, and then the tracks of albums that are none of them. */
export function songsOfArtist(lib: MusicLibrary, key: string): Song[] {
  const by = (s: Song) => s.artist !== null && keyOfArtist(s.artist) === key;
  return withoutRepeats([...lib.songs.filter(by), ...lib.tracks.filter(by)]);
}
export const albumsOfArtist = (lib: MusicLibrary, key: string): Album[] =>
  lib.albums.filter((a) => a.artist !== null && keyOfArtist(a.artist) === key);

// ---------------------------------------------------------------- search

export interface MusicFound {
  songs: Song[];
  albums: Album[];
  artists: Artist[];
}

/** What is searched in, in small letters without accents: made once for each, in each language. */
let textsIn = '';
let texts = new WeakMap<object, { title: string; all: string }>();
function keptText(x: object): { title: string; all: string } | undefined {
  if (textsIn !== locale()) {
    textsIn = locale();
    texts = new WeakMap();
  }
  return texts.get(x);
}
function textOf(
  x: object,
  title: string,
  ...more: (string | null | undefined)[]
): { title: string; all: string } {
  let t = keptText(x);
  if (!t) {
    const name = folded(title);
    texts.set(
      x,
      (t = {
        title: name,
        all: ` ${[name, ...more.map((m) => (m ? folded(m) : ''))].join(' ')}`,
      })
    );
  }
  return t;
}

/** How well it fits: 0 not at all. Every word must begin a word of it, or stand in it when it is long. */
function fits(
  t: { title: string; all: string },
  words: readonly string[],
  whole: string
): number {
  let starts = 0;
  for (const w of words) {
    if (t.all.includes(` ${w}`)) starts++;
    else if (w.length < 3 || !t.all.includes(w)) return 0;
  }
  if (t.title === whole) return 5;
  if (t.title.startsWith(`${whole} `)) return 4;
  if (` ${t.title}`.includes(` ${whole}`)) return 3;
  return starts === words.length ? 2 : 1;
}

function best<T extends object>(
  list: readonly T[],
  text: (x: T) => { title: string; all: string },
  words: readonly string[],
  whole: string
): T[] {
  const found: { x: T; fit: number; i: number }[] = [];
  list.forEach((x, i) => {
    const fit = fits(text(x), words, whole);
    if (fit) found.push({ x, fit, i });
  });
  return found.sort((a, b) => b.fit - a.fit || a.i - b.i).map((f) => f.x);
}

/**
 * Those of a list that have all of the words, the best first. `textsOf`: the title, and what else is
 * searched in, read once for each. `more`: what is known of it only later, or can change.
 */
export function foundIn<T extends object>(
  list: readonly T[],
  query: string,
  textsOf: (x: T) => readonly [string, ...(string | null | undefined)[]],
  more?: (x: T) => string
): T[] {
  const whole = folded(query.slice(0, 200));
  const words = [...new Set(whole.split(' ').filter(Boolean))];
  if (!words.length) return [];
  return best(
    list,
    (x) => {
      const t = keptText(x) ?? textOf(x, ...textsOf(x));
      const now = more?.(x);
      return now ? { title: t.title, all: `${t.all} ${folded(now)}` } : t;
    },
    words,
    whole
  );
}

const genreWords = (genres: readonly MusicGenre[]): string =>
  genres.flatMap((g) => [musicGenreName(g), musicGenreNameEn(g)]).join(' ');
const songText = (s: Song) =>
  textOf(s, s.title, s.artist, s.album, s.name, genreWords(s.genres));
const albumText = (a: Album) =>
  textOf(a, a.title, a.artist, a.name, genreWords(a.genres));
const artistText = (a: Artist) => textOf(a, a.name);
type GenreOf = MusicLibrary['genres'][number];
const genreText = (g: GenreOf) =>
  textOf(g, musicGenreName(g.genre), musicGenreNameEn(g.genre));

/** Those of one list that have all of the words, in the order of that list; without words all. */
function within<T extends object>(
  list: readonly T[],
  query: string,
  text: (x: T) => { title: string; all: string }
): readonly T[] {
  const whole = folded(query.slice(0, 200));
  const words = whole.split(' ').filter(Boolean);
  if (!words.length) return list;
  return list.filter((x) => fits(text(x), words, whole) > 0);
}
export const songsWith = (list: readonly Song[], query: string) =>
  within(list, query, songText);
export const albumsWith = (list: readonly Album[], query: string) =>
  within(list, query, albumText);
export const artistsWith = (list: readonly Artist[], query: string) =>
  within(list, query, artistText);
export const genresWith = (list: readonly GenreOf[], query: string) =>
  within(list, query, genreText);

/** Songs (with the tracks of albums read so far), albums and artists that have all of the words. */
export function searchMusic(lib: MusicLibrary, query: string): MusicFound {
  const whole = folded(query.slice(0, 200));
  const words = [...new Set(whole.split(' ').filter(Boolean))];
  if (!words.length) return { songs: [], albums: [], artists: [] };
  return {
    songs: withoutRepeats(
      best([...lib.songs, ...lib.tracks], songText, words, whole)
    ),
    albums: best(lib.albums, albumText, words, whole),
    artists: best(lib.artists, artistText, words, whole),
  };
}
