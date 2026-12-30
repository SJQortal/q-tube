// The video files on QDN that can be linked, and what a listing needs to know of one: its length and
// a few frames, taken from the file on the node.
import { search } from '../../lib/core';
import { t } from '../../lib/i18n.ts';
import { fileOfLink, looksLikeLink, type FileRef } from '../../lib/linkVideo.ts';
import * as svc from '../../lib/service';
import { readVideo, type VideoInfo } from './media';

export interface FoundFile extends FileRef {
  service: string;
  size: number;
  created: number;
  updated?: number;
  metadata?: { title?: string; mimeType?: string };
}

/** The rows of the files that a pasted link, the words in the field or, without any, a name has. */
export async function findFiles(text: string, owner: string | null, limit: number): Promise<{ rows: FoundFile[]; more: boolean }> {
  const about = { service: 'VIDEO', includemetadata: true };
  const link = fileOfLink(text);
  if (link) {
    // A listing can be of a file with another name than its own, of another publisher too.
    const file = 'listing' in link ? await svc.video(link.name, link.listing).then((v) => v.videoRef, () => null) : link;
    if (!file || ('service' in file && file.service && file.service !== 'VIDEO')) return { rows: [], more: false };
    const rows = await search({ ...about, name: file.name, identifier: file.identifier, exactmatchnames: true, limit: 20 });
    return { rows: rows.filter((r) => r.identifier === file.identifier), more: false };
  }
  if (looksLikeLink(text) || (!text && !owner)) return { rows: [], more: false };
  const rows = await search({ ...about, ...(text ? { query: text } : { name: owner, exactmatchnames: true }), reverse: true, limit });
  return { rows, more: rows.length >= limit };
}

/** The listings that a name has on Q-Tube. */
export async function listingsOf(name: string): Promise<Set<string>> {
  const rows = await search({ service: 'DOCUMENT', identifier: 'qtube_vid_', name, exactmatchnames: true, reverse: true, limit: 500 });
  return new Set(rows.filter((r) => r.size > 64).map((r) => r.identifier));
}

/** The node could not get the file: another time it may. */
export class NotHereError extends Error {}

export type Reading =
  /** The node fetches it: `part` of it is there, 0 to 1. */
  | { step: 'fetching'; part: number }
  | { step: 'reading'; part: number }
  | { step: 'ready'; info: VideoInfo }
  | { step: 'failed'; text: string; again: boolean };

const WAIT_MS = 30 * 60_000;

/**
 * Its length and frames. A node that streams it gives them as soon as it can play; any other has to
 * have all of the file first.
 */
export async function readLinked(file: FileRef, onStep: (r: Reading) => void, signal: AbortSignal): Promise<VideoInfo> {
  const read = () => readVideo(svc.videoSrc(file), (part) => onStep({ step: 'reading', part }), signal);
  const wait = async (canStart: boolean) => {
    onStep({ step: 'fetching', part: 0 });
    const there = await svc.waitForResource('VIDEO', file.name, file.identifier, {
      timeoutMs: WAIT_MS,
      signal,
      canStart,
      onProgress: (percent) => onStep({ step: 'fetching', part: Math.min(1, percent / 100) }),
    });
    signal.throwIfAborted();
    if (!there) throw new NotHereError(t('Your node could not get this file. Somebody who has it needs to be online: try again later.'));
  };
  svc.startDownload('VIDEO', file.name, file.identifier);
  await wait(true);
  const early = await read().catch((e) => {
    signal.throwIfAborted();
    return e as Error;
  });
  // Sound only has no frames.
  if (!(early instanceof Error) && (early.frames.length || !early.width)) return early;
  // All of it was there already: it is the file.
  if ((await svc.status('VIDEO', file.name, file.identifier, false).catch(() => null))?.status === 'READY') {
    if (early instanceof Error) throw early;
    return early;
  }
  await wait(false);
  return read();
}
