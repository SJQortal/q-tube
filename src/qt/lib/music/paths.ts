// The addresses of Music. Everything is in the path: Qortal Hub keeps only that, so its reload,
// Copy link and Back would lose a query. Pure, so it can be tested on its own.
import { isMusicGenre, type MusicGenre } from './genres.ts';
import { artistKey } from './text.ts';
import type { Album, Song } from './types.ts';

/** The pages that take nothing more than their name. */
const PLAIN = [
  'new',
  'genres',
  'albums',
  'artists',
  'liked',
  'recent',
] as const;
export type MusicSection = (typeof PLAIN)[number] | 'videos';

export type MusicPage =
  | { page: 'home' }
  | { page: (typeof PLAIN)[number] }
  /** Music videos: of a kind, with some words, or all of them. */
  | { page: 'videos'; genre?: MusicGenre; query?: string }
  | { page: 'video'; name: string; identifier: string }
  | { page: 'genre'; genre: MusicGenre }
  /** `artist`: its artistKey. */
  | { page: 'artist'; artist: string }
  /** `track`: the identifier of the track the link is of. */
  | { page: 'album'; name: string; identifier: string; track?: string }
  | { page: 'song'; name: string; identifier: string }
  | { page: 'search'; query: string };

const enc = encodeURIComponent;
/** A part the browser or the node would read as more than one, or as a step up, goes as a space. */
const part = (text: string): string =>
  enc(/^\.{1,2}$/.test(text) ? ' ' : text.replace(/[/\\]/g, ' '));

export const MUSIC_PATH = '/music';
export const isMusicPath = (path: string): boolean =>
  /^\/music(\/|$)/.test(path);
export const musicPath = (section: MusicSection): string => `/music/${section}`;
export const genrePath = (genre: MusicGenre): string => `/music/genre/${genre}`;
/** The music videos of a kind (null: of all) that have these words. */
export function musicVideosPath(genre: MusicGenre | null, query = ''): string {
  const words = query.trim();
  if (!words) return `/music/videos${genre ? `/${genre}` : ''}`;
  return `/music/videos/${genre ?? 'all'}/${part(words)}`;
}
/** A music video in its display for music. `/video/…` is the same video as any other. */
export const musicVideoPath = (name: string, identifier: string): string =>
  `/music/video/${enc(name)}/${enc(identifier)}`;
/** An artist's page, from a name in any spelling or from its key. */
export const artistPath = (artist: string): string =>
  `/music/artist/${part(artistKey(artist))}`;
export const albumPath = (a: Pick<Album, 'name' | 'identifier'>): string =>
  `/music/album/${enc(a.name)}/${enc(a.identifier)}`;
export const musicSearchPath = (query: string): string =>
  query.trim() ? `/music/search/${part(query.trim())}` : MUSIC_PATH;

/** The page of a song; for a track of a share its album's, with the track named. */
export function songPath(
  s: Pick<Song, 'name' | 'identifier' | 'albumKey'>
): string {
  if (!s.albumKey) return `/music/song/${enc(s.name)}/${enc(s.identifier)}`;
  const at = s.albumKey.lastIndexOf('/');
  return `${albumPath({ name: s.albumKey.slice(0, at), identifier: s.albumKey.slice(at + 1) })}/${enc(s.identifier)}`;
}

/** What a path of Music shows; null when it is none of its pages. */
export function musicPageOf(path: string): MusicPage | null {
  if (!isMusicPath(path)) return null;
  let p: string[];
  try {
    p = path.replace(/\/+$/, '').split('/').slice(2).map(decodeURIComponent);
  } catch {
    return null; // a stray % in the link
  }
  const [page, a, b, c] = p;
  if (p.length === 0) return { page: 'home' };
  if (p.length === 1)
    return page === 'videos'
      ? { page }
      : PLAIN.includes(page as (typeof PLAIN)[number])
        ? { page: page as (typeof PLAIN)[number] }
        : null;
  if (page === 'videos' && p.length <= 3) {
    if (a !== 'all' && !isMusicGenre(a)) return null;
    const query = (b ?? '').trim().slice(0, 200);
    return {
      page,
      ...(a === 'all' ? {} : { genre: a }),
      ...(query ? { query } : {}),
    };
  }
  if (page === 'video' && p.length === 3 && a && b)
    return { page, name: a, identifier: b };
  if (page === 'genre' && p.length === 2)
    return isMusicGenre(a) ? { page, genre: a } : null;
  if (page === 'artist' && p.length === 2)
    return a.trim() ? { page, artist: artistKey(a) } : null;
  if (page === 'search' && p.length === 2)
    return { page, query: a.trim().slice(0, 200) };
  if (page === 'song' && p.length === 3 && a && b)
    return { page, name: a, identifier: b };
  if (page === 'album' && (p.length === 3 || p.length === 4) && a && b)
    return { page, name: a, identifier: b, ...(c ? { track: c } : {}) };
  return null;
}
