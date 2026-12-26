// Whether the node plays a video while it still downloads it (Qortal Core with qdnStreamingEnabled,
// lib/streaming.ts). Any other node starts a video when it has all of it, and there the wait for one
// looks as it always did: how much of the file is here, not how long until it starts.
import { useSyncExternalStore } from 'react';
import { request } from './core';

let streams = false;
let isAsked = false;
const listeners = new Set<() => void>();

export const nodeStreams = (): boolean => streams;

/** The node said so, here or with the status of a file. */
export function noteStreams() {
  if (streams) return;
  streams = true;
  listeners.forEach((changed) => changed());
}

/** Asks the node once. One that does not know the setting, or does not tell, gives an error. */
export async function askStreams(): Promise<void> {
  if (isAsked) return;
  isAsked = true;
  try {
    const res = await request('/admin/settings/qdnStreamingEnabled', 10_000);
    if (res.ok && (await res.text()).trim() === 'true') noteStreams();
  } catch {
    /* the status of the first video that it streams tells */
  }
}

const onChange = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};
export const useNodeStreams = (): boolean => useSyncExternalStore(onChange, nodeStreams);
