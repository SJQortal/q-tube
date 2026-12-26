// Where this device keeps the hover clips of listings (lib/hoverClip.ts): each under `c:<name>/<id>`,
// apart from the details of its listing, which stay in memory. Both the app's own cards (service.ts)
// and the title pages' (subscreen.ts) keep them. A module of its own, as subscreen.ts is a small one
// that must not load service.ts and all it needs (missingDetails.ts starts to work once it is loaded).
import { idb } from './core';
import { clipOf } from './hoverClip';

/** What `keepClip` said of a document, as the title pages and their cards read one several times. */
const clipsKept = new WeakMap<object, boolean>();
/** Keeps the hover clip of a listing just read, when it has one that can be shown (lib/hoverClip.ts). */
export function keepClip(name: string, metadataId: string, doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false;
  let has = clipsKept.get(doc);
  if (has === undefined) {
    const clip = clipOf(doc);
    if (clip) void idb.set(`c:${name}/${metadataId}`, clip);
    clipsKept.set(doc, (has = clip !== null));
  }
  return has;
}
