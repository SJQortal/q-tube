// The wait for a video, by its address: the node's answers go in from its status (lib/queries.ts),
// and the loading screens read it from here, as the page, the player and the small player follow
// each other.
import { useSyncExternalStore } from 'react';
import { nodeStreams } from './nodeStreams';
import { StartClock, wholeWait, type StartWait, type WaitFor } from './startWait.ts';
import { loadedParts, type Part } from './streaming.ts';
import type { ResourceStatus } from './types';

const KEEP = 12;
const clocks = new Map<string, StartClock>();
/** What was read last: the same object while nothing changed that shows. */
const reads = new Map<string, StartWait>();

export function noteStatus(src: string, s: ResourceStatus) {
  const clock = clocks.get(src) ?? new StartClock();
  clocks.delete(src);
  clocks.set(src, clock);
  for (const old of clocks.keys()) {
    if (clocks.size <= KEEP) break;
    clocks.delete(old);
  }
  clock.note(s, Date.now());
  noteParts(src, loadedParts(s));
}

/** Nobody looked at it for a while: what the node said then is old. */
export const forgetStatus = (src: string) => void clocks.delete(src);

/** By address: which parts the node has. The same list while nothing changed. */
const loaded = new Map<string, Part[]>();
const listeners = new Set<() => void>();
function noteParts(src: string, parts: Part[] | null) {
  const last = loaded.get(src);
  // A node that says nothing (it forgot the stream, or started anew) still has what it had.
  if (!parts || JSON.stringify(last) === JSON.stringify(parts)) return;
  loaded.delete(src);
  loaded.set(src, parts);
  if (loaded.size > KEEP) loaded.delete(loaded.keys().next().value!);
  listeners.forEach((changed) => changed());
}

const onParts = (changed: () => void) => {
  listeners.add(changed);
  return () => void listeners.delete(changed);
};

/** Which parts of the file at this address the node has; null while it has not said. */
export const useLoadedParts = (src: string | null): Part[] | null =>
  useSyncExternalStore(onParts, () => (src && loaded.get(src)) || null);

const NO_CLOCK = new StartClock();

function read(src: string | null, whole: boolean, from: number): StartWait {
  const clock = (src && clocks.get(src)) || NO_CLOCK;
  const streams = nodeStreams();
  const now = streams ? clock.read(Date.now(), { whole, from }) : wholeWait(clock.last);
  if (streams && now.progress != null) now.progress = Math.round(now.progress * 200) / 200;
  const key = `${whole} ${from} ${src}`;
  const last = reads.get(key);
  if (last && JSON.stringify(last) === JSON.stringify(now)) return last;
  if (reads.size > 2 * KEEP) reads.clear();
  reads.set(key, now);
  return now;
}

const everyMoment = (changed: () => void) => {
  const timer = window.setInterval(changed, 250);
  return () => window.clearInterval(timer);
};

const never = () => () => undefined;

/** How far the file at this address is, for a player that waits for it. */
export const useStartWait = (
  src: string | null,
  { whole = false, from = 0 }: WaitFor = {}
): StartWait => useSyncExternalStore(src ? everyMoment : never, () => read(src, whole, from));

/** How many pieces of the file at this address the node still needs; null while it has not said. */
export const useMissing = (src: string | null): number | null =>
  useSyncExternalStore(everyMoment, () =>
    src ? (clocks.get(src)?.missing ?? null) : null
  );
