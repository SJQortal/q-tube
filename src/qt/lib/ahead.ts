// What plays next is fetched while this one still plays: it is on the node, or can start, when its
// turn comes. The players call `getAhead` as they play, as often as they like.
import { buildStatus, startDownload, status } from './service';
import { nextLook } from './streaming.ts';
import type { ResourceStatus } from './types';

export interface FileRef {
  service: string;
  name: string;
  identifier: string;
}

interface Ahead {
  /** When to ask the node again. */
  at: number;
  /** What it said last. */
  said: ResourceStatus | null;
}
/** The node did not answer. */
const LATER_MS = 60_000;
const KEEP = 40;
const files = new Map<string, Ahead>();

/** Has the node fetch a file, and tells what the node said of it last. */
export function getAhead({
  service,
  name,
  identifier,
}: FileRef): ResourceStatus | null {
  const key = `${service}/${name}/${identifier}`;
  const was = files.get(key);
  if (was && Date.now() < was.at) return was.said;
  const file = was ?? { at: 0, said: null };
  files.delete(key);
  files.set(key, file);
  if (files.size > KEEP) files.delete(files.keys().next().value!);
  file.at = Date.now() + LATER_MS; // while it answers
  void status(service, name, identifier, false)
    .then((s) => {
      const next = nextLook(s);
      file.said = s;
      file.at = Date.now() + next.look;
      if (next.build)
        void buildStatus(service, name, identifier).catch(() => undefined);
      if (next.fetch) startDownload(service, name, identifier, s);
    })
    .catch(() => undefined);
  return file.said;
}
