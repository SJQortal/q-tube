// A node can play a video while it still downloads it (Qortal Core with qdnStreamingEnabled). The
// status of the file says so: `streamable` is false while the node has too little of it, and true
// once it can start. The field is missing whenever nothing is streamed: on a Core without this,
// before the download was asked for, and at READY. The address stays the same all along. Pure, so
// it can be tested on its own.
import type { ResourceStatus } from './types';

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
