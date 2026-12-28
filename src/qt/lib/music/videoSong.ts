// A music video among the songs of the music player: there its sound plays, with its thumbnail as the
// cover. It goes by its listing (the DOCUMENT); the file is the one the listing names. Pure, so it
// can be tested on its own (scripts/test-video-song.mjs).
import { fileKey } from './keys.ts';
import type { MusicFile, Song } from './types.ts';
import { splitVideoTitle } from './videoTitle.ts';

export interface VideoRef {
  name: string;
  /** `qtube_vid_…_metadata`. */
  metadataId: string;
  title: string;
  created?: number | null;
}

/** `knows`: whether there is an artist of this key (videoTitle.ts). */
export function songOfVideo(
  v: VideoRef,
  knows?: (key: string) => boolean
): Song {
  const { artist, title } = splitVideoTitle(v.title, v.name, knows);
  const file = { service: 'DOCUMENT', name: v.name, identifier: v.metadataId };
  return {
    ...file,
    key: fileKey(file),
    source: 'qtube',
    title,
    artist,
    album: null,
    genres: [],
    cover: null,
    size: 0,
    created: v.created ?? 0,
  };
}

/** Where Q-Tube puts the file of a video, for one whose listing cannot be read. */
export const usualFile = (s: Pick<Song, 'name' | 'identifier'>): MusicFile => ({
  service: 'VIDEO',
  name: s.name,
  identifier: s.identifier.replace(/_metadata$/, ''),
});
/** The file a listing names, which anybody can have written. */
export function namedFile(
  ref: unknown,
  s: Pick<Song, 'name' | 'identifier'>
): MusicFile {
  const { service, name, identifier } = (ref ?? {}) as Record<string, unknown>;
  const text = (x: unknown): x is string => typeof x === 'string' && x !== '';
  return text(name) && text(identifier)
    ? { service: text(service) ? service : 'VIDEO', name, identifier }
    : usualFile(s);
}

export const isVideoSong = (s: Pick<Song, 'source'>): boolean =>
  s.source === 'qtube';

/** The video that such a song is. */
export const videoOfSong = (
  s: Pick<Song, 'name' | 'identifier'>
): { name: string; metadataId: string } => ({
  name: s.name,
  metadataId: s.identifier,
});
