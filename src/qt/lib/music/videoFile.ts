// The file whose sound plays for a music video in the music player (videoSong.ts): the one its
// listing names. The listing is read as the video's page reads it, and once for both of them.
import { create } from 'zustand';
import { resourceUrl } from '../core';
import { isGoneError } from '../gone';
import { qk, queryClient } from '../queries';
import * as svc from '../service';
import type { MusicFile, Song } from './types.ts';
import { isVideoSong, namedFile, usualFile, videoOfSong } from './videoSong.ts';

interface Found {
  file: MusicFile;
  /** In bytes; 0 when not known. */
  size: number;
  /** The listing did not come, and this is where nearly every video is: when to read it once more. */
  again?: number;
}
/** By the song's key; null for a video its publisher deleted. */
const useFound = create<Record<string, Found | null>>(() => ({}));
const { getState: found } = useFound;

/** So long a listing may take before its video is looked for where nearly all are. */
const LISTING_MS = 10_000;
const AGAIN_MS = 30_000;

/** What the song plays from; null for a video while that is not known, and for a deleted one. */
export const songFile = (s: Song): MusicFile | null =>
  isVideoSong(s) ? (found()[s.key]?.file ?? null) : s;
export const songSize = (s: Song): number =>
  isVideoSong(s) ? (found()[s.key]?.size ?? 0) : s.size;

/** The address the song plays from, once it is known. */
export function useSongSrc(s: Song | null): string | null {
  const known = useFound((all) => (s && isVideoSong(s) ? all[s.key]?.file : s));
  return known
    ? resourceUrl(known.service, known.name, known.identifier)
    : null;
}

/** Only where nearly all are: its listing may still come, and name another file. */
export const isGuess = (s: Song): boolean =>
  isVideoSong(s) && found()[s.key]?.again !== undefined;

const finding = new Map<string, Promise<MusicFile | null>>();
/** Its listing is still to be read (again, when it did not come before). */
export function isToFind(s: Song): boolean {
  if (!isVideoSong(s) || finding.has(s.key)) return false;
  const known = found()[s.key];
  return known === undefined || (known?.again ?? Infinity) <= Date.now();
}

/** Reads which file a video is; null when its publisher deleted it. */
export function findFile(s: Song): Promise<MusicFile | null> {
  const had = finding.get(s.key);
  if (had) return had;
  const looking = look(s).finally(() => finding.delete(s.key));
  finding.set(s.key, looking);
  return looking;
}
async function look(s: Song): Promise<MusicFile | null> {
  const keep = (x: Found | null) => useFound.setState({ [s.key]: x });
  const usual = () => {
    const known = found()[s.key];
    if (known === undefined || known?.again)
      keep({ file: usualFile(s), size: 0, again: Date.now() + AGAIN_MS });
  };
  const { name, metadataId } = videoOfSong(s);
  const read = queryClient
    .fetchQuery({
      queryKey: qk.video(name, metadataId),
      queryFn: () => svc.video(name, metadataId),
      staleTime: 5 * 60_000,
      retry: 0,
    })
    .then(
      (v) => keep({ file: namedFile(v.videoRef, s), size: v.fileSize ?? 0 }),
      (e) => (isGoneError(e) ? keep(null) : usual())
    );
  let timer = 0;
  const late = new Promise<void>((done) => {
    timer = window.setTimeout(() => {
      usual();
      done();
    }, LISTING_MS);
  });
  await Promise.race([read, late]);
  clearTimeout(timer);
  return songFile(s);
}
