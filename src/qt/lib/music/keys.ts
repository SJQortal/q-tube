// What names a song, an album or a picture, small enough for what runs from the start of the app.
import type { MusicFile } from './types.ts';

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
  x.artist ?? 'Unknown artist';
