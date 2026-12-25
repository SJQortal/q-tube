// The wait for a video, by its address: the node's answers go in from its status (lib/queries.ts),
// and the loading screens read it from here, as the page, the player and the small player follow
// each other.
import { useSyncExternalStore } from 'react';
import { StartClock, type StartWait, type WaitFor } from './startWait.ts';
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
}

const NO_CLOCK = new StartClock();

function read(src: string | null, whole: boolean, from: number): StartWait {
  const clock = (src && clocks.get(src)) || NO_CLOCK;
  const now = clock.read(Date.now(), { whole, from });
  if (now.progress != null) now.progress = Math.round(now.progress * 200) / 200;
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

/** How far the file at this address is, for a player that waits for it. */
export const useStartWait = (
  src: string | null,
  { whole = false, from = 0 }: WaitFor = {}
): StartWait => useSyncExternalStore(everyMoment, () => read(src, whole, from));

/** How many pieces of the file at this address the node still needs; null while it has not said. */
export const useMissing = (src: string | null): number | null =>
  useSyncExternalStore(everyMoment, () =>
    src ? (clocks.get(src)?.missing ?? null) : null
  );
