// Songs in a playlist. Its body keeps `videos` as it always was; the songs are in a key beside it,
// which older versions do not read:
//   "songs": [{ at, service, name, identifier, title, artist?, album?, albumKey?, track?, source, cover? }]
// `at` is how many of `videos` come before the song. One that is no place in the list (too big, no
// whole number) is the end. Songs of the same place are in the order of the array. The key is left
// out when there are none. Whatever changes the videos of a body goes through placesOf and withPlaces
// (or keepVideos, addVideos), so every song stays between the same two videos.
// Pure, so it can be tested on its own (scripts/test-playlist-songs.mjs).
import { tn } from './i18n.ts';
import {
  EARBUMP_PREFIX,
  isId,
  isName,
  QMUSIC_PREFIX,
  QSHARE_PREFIX,
} from './music/ids.ts';
import { fileKey } from './music/keys.ts';
import { line, titleOfId } from './music/text.ts';
import type { MusicFile, Song, SongSource } from './music/types.ts';

type Fields = Record<string, unknown>;
type Body = Fields | null | undefined;

/** An entry of a playlist, as its body has it. */
export type Placed = { video: unknown } | { song: Fields };

/** A song of a playlist, after `at` of its videos. */
export interface ListedSong {
  at: number;
  song: Song;
}

/** At most this many videos are read, and as many songs. */
const READ_MAX = 1000;
/**
 * The most songs and videos the player's queue is saved with, and their most bytes. A song takes
 * some 300 bytes and up to three times that with long names in other scripts: with a picture the
 * playlist stays well below the 450,000 bytes a public node takes (DOCUMENT_BUDGET), and the list
 * can still be put in order by hand.
 */
export const SAVED_MAX = 500;
export const SAVED_BYTES = 300_000;

const isFields = (x: unknown): x is Fields =>
  Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const listOf = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** The songs and videos of a body in their order. */
export function placesOf(body: Body): Placed[] {
  const videos = listOf(body?.videos);
  const places = new Map<number, Placed[]>();
  for (const song of listOf(body?.songs)) {
    if (!isFields(song)) continue;
    const { at } = song;
    const isPlace =
      Number.isInteger(at) &&
      (at as number) >= 0 &&
      (at as number) < videos.length;
    const place = isPlace ? (at as number) : videos.length;
    const there = places.get(place);
    if (there) there.push({ song });
    else places.set(place, [{ song }]);
  }
  return [...videos, null].flatMap((video, i) => [
    ...(places.get(i) ?? []),
    ...(i < videos.length ? [{ video }] : []),
  ]);
}

/** The body with these songs and videos, in this order: everything else as it was. */
export function withPlaces<B extends Fields>(
  body: B,
  places: readonly Placed[]
): B & { videos: unknown[] } {
  const videos: unknown[] = [];
  const songs: Fields[] = [];
  for (const p of places) {
    if ('video' in p) videos.push(p.video);
    else {
      const at = videos.length;
      songs.push(Object.assign({ at }, p.song, { at }));
    }
  }
  const out: B & { videos: unknown[] } = { ...body, videos };
  if (songs.length) return Object.assign(out, { songs });
  delete (out as Fields).songs;
  return out;
}

/** The body with only the videos that `keep` keeps, and all of its songs. */
export const keepVideos = <B extends Fields>(
  body: B,
  keep: (video: unknown) => boolean
) =>
  withPlaces(
    body,
    placesOf(body).filter((p) => !('video' in p) || keep(p.video))
  );

/** The body with more videos at its end, after the songs there. */
export const addVideos = <B extends Fields>(
  body: B,
  added: readonly unknown[]
) =>
  withPlaces(body, [
    ...placesOf(body),
    ...added.map((video): Placed => ({ video })),
  ]);

/** The picture of a song of Ear-Bump or Q-Music: always the one published with it. */
const ownCover = (s: { name: string; identifier: string }): MusicFile => ({
  service: 'THUMBNAIL',
  name: s.name,
  identifier: s.identifier,
});

function fileOf(x: unknown, services: readonly string[]): MusicFile | null {
  if (!isFields(x)) return null;
  const { service, name, identifier } = x;
  return services.includes(service as string) && isName(name) && isId(identifier)
    ? { service: service as string, name, identifier }
    : null;
}

/** `<publisher>/<identifier>` of a share in Q-Share. */
function isShareKey(x: unknown): x is string {
  if (typeof x !== 'string') return false;
  const cut = x.lastIndexOf('/');
  const id = x.slice(cut + 1);
  return (
    cut > 0 &&
    isName(x.slice(0, cut)) &&
    isId(id) &&
    id.startsWith(QSHARE_PREFIX)
  );
}

/** A song as the player takes it; null when the entry names none that can be played here. */
export function songOfEntry(entry: unknown): Song | null {
  if (!isFields(entry)) return null;
  const { source } = entry;
  if (source !== 'earbump' && source !== 'qmusic' && source !== 'qshare')
    return null;
  const isShare = source === 'qshare';
  const file = fileOf(entry, isShare ? ['FILE', 'AUDIO'] : ['AUDIO']);
  if (!file) return null;
  const prefix = source === 'earbump' ? EARBUMP_PREFIX : QMUSIC_PREFIX;
  if (!isShare && !file.identifier.startsWith(prefix)) return null;
  const { track } = entry;
  return {
    ...file,
    key: fileKey(file),
    source,
    title: line(entry.title) || titleOfId(file.identifier),
    artist: line(entry.artist, 120) || null,
    album: line(entry.album) || null,
    ...(isShare && isShareKey(entry.albumKey)
      ? { albumKey: entry.albumKey }
      : {}),
    ...(Number.isInteger(track) &&
    (track as number) > 0 &&
    (track as number) < 10_000
      ? { track: track as number }
      : {}),
    genres: [],
    cover: isShare
      ? fileOf(entry.cover, ['THUMBNAIL', 'FILE'])
      : ownCover(file),
    size: 0,
    created: 0,
  };
}

/**
 * What the editor shows of an entry that is no song here, as one of a source that only a later version
 * knows: it cannot be played, and stays in the playlist. Null when it names nothing.
 */
export function unknownSong(entry: Fields): Song | null {
  const name = line(entry.name, 40);
  const identifier = line(entry.identifier);
  if (!name || !identifier) return null;
  const file = { service: String(entry.service), name, identifier };
  return {
    ...file,
    key: fileKey(file),
    source: entry.source as SongSource,
    title: line(entry.title) || titleOfId(identifier),
    artist: line(entry.artist, 120) || null,
    album: null,
    genres: [],
    cover: null,
    size: 0,
    created: 0,
  };
}

/** A song as a playlist lists it. (The cover of Ear-Bump and Q-Music follows from the song.) */
export const entryOfSong = (s: Song): Fields => ({
  service: s.service,
  name: s.name,
  identifier: s.identifier,
  title: s.title,
  ...(s.artist ? { artist: s.artist } : {}),
  ...(s.album ? { album: s.album } : {}),
  ...(s.albumKey ? { albumKey: s.albumKey } : {}),
  ...(s.track ? { track: s.track } : {}),
  source: s.source,
  ...(s.source === 'qshare' && s.cover
    ? {
        cover: {
          service: s.cover.service,
          name: s.cover.name,
          identifier: s.cover.identifier,
        },
      }
    : {}),
});

/** True when the entry is this song (names go by their letters, whatever their case). */
export const isSameSong = (entry: Fields, s: MusicFile): boolean =>
  entry.service === s.service &&
  entry.identifier === s.identifier &&
  typeof entry.name === 'string' &&
  entry.name.toLowerCase() === s.name.toLowerCase();

/** The songs of a body, with their places among those of its videos that `read` can read. */
export function readPlaces<V>(
  body: Body,
  read: (video: unknown) => V | null
): { videos: V[]; songs: ListedSong[] } {
  const videos: V[] = [];
  const songs: ListedSong[] = [];
  let seen = 0;
  for (const p of placesOf(body)) {
    if ('video' in p) {
      const v = seen++ < READ_MAX ? read(p.video) : null;
      if (v !== null) videos.push(v);
    } else if (songs.length < READ_MAX) {
      const song = songOfEntry(p.song);
      if (song) songs.push({ at: videos.length, song });
    }
  }
  return { videos, songs };
}

/** Videos and songs in the order of the playlist; `at`: a video's place among the videos. */
export function mixed<V>(
  videos: readonly V[],
  songs: readonly ListedSong[] = []
): ({ video: V; at: number } | { song: Song })[] {
  const out: ({ video: V; at: number } | { song: Song })[] = [];
  let k = 0;
  for (let at = 0; at <= videos.length; at++) {
    while (k < songs.length && (songs[k].at <= at || at === videos.length))
      out.push({ song: songs[k++].song });
    if (at < videos.length) out.push({ video: videos[at], at });
  }
  return out;
}

/** The songs with their places after some of the videos were left out; `kept`: the places of the others. */
export const placesAmong = (
  songs: readonly ListedSong[],
  kept: readonly number[]
): ListedSong[] =>
  songs.map((s) => ({ ...s, at: kept.filter((i) => i < s.at).length }));

// ---------------------------------------------------------------- how many

/**
 * How many songs there are, for the start of the QDN description (`**category:3;…;s:12;c:…**`): a
 * card tells it before the playlist is read. Older versions do not look at it.
 */
export const songsHeader = (songs: unknown): string => {
  const n = readPlaces({ songs }, () => null).songs.length;
  return n ? `s:${n};` : '';
};

export const headerSongs = (description: string | null | undefined): number =>
  Number(
    /^\*\*(?:[^*]*;)?s:(\d{1,4});/.exec(String(description ?? ''))?.[1] ?? 0
  );

/** "3 videos", "12 songs", "15 songs and videos"; `atLeast`: there may be more videos. */
export function playlistCount(
  videos: number,
  songs = 0,
  atLeast = false
): string {
  if (songs && !videos) return tn(songs, '{n} song', '{n} songs');
  const n = videos + songs;
  if (songs)
    return atLeast
      ? tn(n, '{n}+ song or video', '{n}+ songs and videos')
      : tn(n, '{n} song or video', '{n} songs and videos');
  return atLeast
    ? tn(n, '{n}+ video', '{n}+ videos')
    : tn(n, '{n} video', '{n} videos');
}

// ---------------------------------------------------------------- saving the player's queue

/**
 * What a playlist of the player's queue lists: everything once, where it plays first (`at`: what
 * plays now). When that is too much, what plays and what comes goes before what has played.
 */
export function toSave(
  songs: readonly Song[],
  at: number
): { songs: Song[]; left: number } {
  const once = (some: readonly Song[]) => [
    ...new Map(some.map((s) => [s.key, s])).values(),
  ];
  const encoder = new TextEncoder();
  const taken = new Set<string>();
  let bytes = 0;
  const fits = (s: Song): boolean => {
    if (taken.has(s.key)) return true;
    if (taken.size === SAVED_MAX) return false;
    bytes += encoder.encode(JSON.stringify(entryOfSong(s))).length + 12;
    if (bytes > SAVED_BYTES) return false;
    taken.add(s.key);
    return true;
  };
  let from = Math.max(0, at);
  let to = from;
  while (to < songs.length && fits(songs[to])) to++;
  if (to === songs.length) while (from > 0 && fits(songs[from - 1])) from--;
  return {
    songs: once(songs.slice(from, to)),
    left: once(songs).length - taken.size,
  };
}
