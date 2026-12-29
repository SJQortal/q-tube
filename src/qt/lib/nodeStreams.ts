// Whether the node plays a video while it still downloads it (Qortal Core with qdnStreamingEnabled,
// lib/streaming.ts). Any other node starts a video when it has all of it, and there the wait for one
// looks as it always did: how much of the file is here, not how long until it starts.
import { useSyncExternalStore } from 'react';
import { streamsFrom } from './streaming.ts';

let streams = false;
/** It said, or showed, that it does not: a video is there once all of it is. */
let isWhole = false;
let isAsked = false;
const listeners = new Set<() => void>();

export const nodeStreams = (): boolean => streams;

/** The node said so, here or with the status of a file. */
export function noteStreams() {
  if (streams) return;
  streams = true;
  isWhole = false;
  listeners.forEach((changed) => changed());
}
function noteWhole() {
  if (streams || isWhole) return;
  isWhole = true;
  listeners.forEach((changed) => changed());
}

/** So many answers in a row about a file that is being fetched, without a word of a stream. */
const WITHOUT = 3;
let without = { file: '', times: 0 };
/**
 * The node fetches this video or song and says nothing of a stream. One that did not tell at the
 * start (a public node, where nobody may ask for its settings) shows with this that it has none.
 */
export function noteUnstreamed(file: string) {
  without = { file, times: without.file === file ? without.times + 1 : 1 };
  if (without.times >= WITHOUT) noteWhole();
}

/**
 * Asks the node once. One that does not know the setting, or does not tell, gives an error. Not with
 * nodeFetch: a refusal here says nothing about how the node takes the other requests.
 */
export async function askStreams(): Promise<void> {
  if (isAsked) return;
  isAsked = true;
  try {
    const res = await fetch('/admin/settings/qdnStreamingEnabled', { credentials: 'omit', signal: AbortSignal.timeout(10_000) });
    const said = streamsFrom(res.status, await res.text());
    if (said) noteStreams();
    else if (said === false) noteWhole();
  } catch {
    /* the status of the first video that it streams tells */
  }
}

const onChange = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};
export const useNodeStreams = (): boolean => useSyncExternalStore(onChange, nodeStreams);
/** The node is known to fetch a whole video before it plays. Not the opposite of the above: at first neither is known. */
export const useNodeLoadsWhole = (): boolean => useSyncExternalStore(onChange, () => isWhole);
