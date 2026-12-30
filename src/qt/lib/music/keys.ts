// What names a song, an album or a picture, small enough for what runs from the start of the app.
import { t } from '../i18n.ts';
import type { MusicFile, Song } from './types.ts';

export const fileKey = (f: MusicFile): string =>
  `${f.service}/${f.name}/${f.identifier}`;
export const albumKey = (a: { name: string; identifier: string }): string =>
  `${a.name}/${a.identifier}`;
/** When the row's resource last changed. */
export const stampOf = (r: {
  created: number;
  updated?: number | null;
}): number => r.updated ?? r.created;

/** The artist as it is shown, also when nobody said who it is. */
export const artistLabel = (x: { artist: string | null }): string =>
  x.artist ?? t('Unknown artist');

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
