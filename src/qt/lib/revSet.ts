// Several video Revs posted together, as Torq shares a set of them: they keep their order in
// everyone's Revs, because each says in its description which set it is of and where it stands.
// Pure (no page, no node), so scripts/test-several-revs.mjs tests it on its own.

/** The most Revs of one set: as many as Torq shows of a person. */
export const REV_SET_MAX = 10;

/** Where a Rev stands in its set. */
export interface RevPlace {
  batchId: string;
  /** From 0. */
  batchIndex: number;
}

/** A set's identifier, as Torq makes it: when it was first posted. */
export const newRevSetId = (now = Date.now()): string =>
  Math.floor(now).toString(36);

/** The fourth field of a Rev's description, which readers take only in this form. */
export function placeText(place: RevPlace | null | undefined): string {
  const said = place ? `${place.batchId}.${place.batchIndex}` : '';
  return /^[0-9a-z]{1,11}\.\d{1,2}$/.test(said) ? said : '';
}

/**
 * How many Revs go in one request. Each is three files, and a node takes 25 transactions of one
 * account until the next block.
 */
export const REVS_IN_REQUEST = 6;

/** What is still to post, in requests. */
export function revRequests<T extends { identifier: string }>(
  revs: readonly T[],
  posted: ReadonlySet<string>
): T[][] {
  const left = revs.filter((r) => !posted.has(r.identifier));
  return Array.from({ length: Math.ceil(left.length / REVS_IN_REQUEST) }, (_, i) =>
    left.slice(i * REVS_IN_REQUEST, (i + 1) * REVS_IN_REQUEST)
  );
}

/** `list` with the one at `from` moved by `by` places. */
export function movedBy<T>(list: readonly T[], from: number, by: number): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return [...list];
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
