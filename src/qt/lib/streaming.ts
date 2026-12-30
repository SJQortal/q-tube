// A node can play a video while it still downloads it (Qortal Core with qdnStreamingEnabled). The
// status of the file says so: `streamable` is false while the node has too little of it, and true
// once it can start. The field is missing whenever nothing is streamed: on a Core without this,
// before the download was asked for, and at READY. The address stays the same all along. Pure, so
// it can be tested on its own.
import type { ResourceStatus } from './types';

/**
 * Whether the node streams, from its answer about that setting; null when it did not tell. An older
 * Core does not know the setting, and answers with an error of its own; a node that nobody may ask
 * refuses, and what stands before a node can have errors too.
 */
export function streamsFrom(status: number, text: string): boolean | null {
  const said = text.trim();
  if (status === 200) return said === 'true' ? true : said === 'false' ? false : null;
  return [400, 404, 500].includes(status) ? false : null;
}

/** The player can load it: the node has all of it, or enough to start. */
export const canStart = (s: ResourceStatus | null | undefined): boolean =>
  s?.status === 'READY' || s?.streamable === true;

/** When to ask the node about the file again (ms); false once there is nothing more to hear. */
export function askAgainIn(
  s: ResourceStatus | null | undefined,
  answers: number
): number | false {
  if (s?.status === 'READY' || s?.status === 'NOT_PUBLISHED') return false;
  // About to start: any longer and it starts that much later.
  if (s?.streamable === false) return s.totalStartChunkCount ? 700 : 1000;
  return answers > 20 ? 3000 : 1500;
}

/** The node has every piece and puts the file together. */
export const TOGETHER = ['DOWNLOADED', 'BUILDING', 'BUILT'];

/**
 * The node has to be asked for the download once more. One that `streams` forgets a stream when it
 * starts anew, and when nobody asked about the file for 10 minutes. Never while it puts the file
 * together: another request would only wait for that, and can make it fail.
 */
export const askAnew = (s: ResourceStatus, streams: boolean): boolean =>
  streams && s.streamable === undefined && !TOGETHER.includes(s.status);

/** A stretch of the video, 0-1 of its length. */
export interface Part {
  from: number;
  to: number;
}

const ALL: Part[] = [{ from: 0, to: 1 }];
const share = (percent: unknown): number =>
  Math.min(1, Math.max(0, Number(percent) / 100)) || 0;

/**
 * Where the video plays without waiting for the node's download; null while the node has not said.
 * It counts in bytes, so a place in time is off by a little.
 */
export function loadedParts(s: ResourceStatus | null | undefined): Part[] | null {
  if (s?.status === 'READY') return ALL;
  if (!Array.isArray(s?.loadedParts)) return null;
  return s.loadedParts
    .map((p) => ({ from: share(p?.from), to: share(p?.to) }))
    .filter((p) => p.to > p.from);
}

/**
 * The grey stretches of the timeline: what the node has, and what the browser holds round the place
 * where it plays (`held`), which the node's last answer may not have yet. In order, none touching.
 */
export function greyParts(node: Part[] | null, held: Part | null): Part[] {
  const all = [...(node ?? []), ...(held && held.to > held.from ? [held] : [])];
  all.sort((a, b) => a.from - b.from);
  const parts: Part[] = [];
  for (const p of all) {
    const last = parts[parts.length - 1];
    if (last && p.from <= last.to) last.to = Math.max(last.to, p.to);
    else parts.push({ ...p });
  }
  return parts;
}

/** What the player knows of its file. */
export interface FileState {
  /** The player can load it. */
  ready: boolean;
  /** The node has all of it. */
  complete?: boolean;
  /** It cannot be had. */
  failed?: boolean;
}

/**
 * The file as it `was`, and what a page or the node says of it `now`. A video that can play stays
 * so, also when `streamable` goes away again (the node started anew): what is loaded plays on. One
 * that broke off (`cut`) waits for all of it instead.
 */
export function fileState(
  was: FileState,
  now: FileState,
  cut: boolean
): Required<FileState> {
  const complete = Boolean(now.complete || was.complete);
  return {
    ready: cut ? complete : now.ready || was.ready,
    complete,
    failed: Boolean(now.failed) && !was.ready,
  };
}

// ---------------------------------------------------------------- the next file, fetched ahead (lib/ahead.ts)
/** How often the node is asked how far it is. A node that streams also forgets a file nobody asks about. */
const LOOK_MS = 5000;
/** It can start: only so that the node goes on with the rest. */
const REST_MS = 30_000;
/** It is here, or the node cannot have it now. */
const LATER_MS = 60_000;

/** What to do about an answer of the node, and when to look again. */
export function nextLook(s: ResourceStatus): {
  look: number;
  /** All pieces are there, and nobody put them together yet. */
  build: boolean;
  fetch: boolean;
} {
  // (Also when it is here: a node can delete it again, and what it says once can be wrong.)
  if (
    [
      'READY',
      'NOT_PUBLISHED',
      'BLOCKED',
      'UNSUPPORTED',
      'BUILD_FAILED',
    ].includes(s.status)
  )
    return { look: LATER_MS, build: false, fetch: false };
  // A node that streams puts it together by itself.
  const build = s.status === 'DOWNLOADED' && s.streamable === undefined;
  return {
    look: canStart(s) ? REST_MS : LOOK_MS,
    build,
    fetch: !build && s.status !== 'BUILDING',
  };
}
