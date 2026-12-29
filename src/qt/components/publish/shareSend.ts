// Sharing on Q-Share what was just published on Q-Tube: what is still to send, in which requests,
// and what Hub's answers mean. It follows the videos, in requests of its own: the files and picture
// of each share before its document, and the collection that lists them last. A share keeps its
// identifiers while the window is open, so trying again never makes a second copy.
import { HOST, toBase64 } from '../../lib/core';
import { t } from '../../lib/i18n.ts';
import {
  packRequests,
  resourceKey,
  sentBeforeStop,
  type PublishOutcome,
  type PublishResource,
  type ResourceStatus,
} from '../../lib/publishVideo';
import {
  collectionDocument,
  hasShares,
  withShares,
  type BuiltShare,
  type CollectionBody,
} from '../../lib/qshare.ts';
import { omit, processed } from './sendState';

export interface PlannedShare {
  identifier: string;
  title: string;
  /** For the list in the window. */
  cover: string | null;
  /** How many files it has, those on Q-Tube too. */
  count: number;
  /** Its files and its picture. */
  parts: PublishResource[];
  document: PublishResource;
}

export interface PlannedCollection {
  isNew: boolean;
  identifier: string;
  title: string;
  /** A new one's, without its shares. */
  body: CollectionBody | null;
}

export interface SharePlan {
  name: string;
  shares: PlannedShare[];
  collection: PlannedCollection | null;
}

export interface ShareState {
  plan: SharePlan;
  statuses: Record<string, ResourceStatus>;
  failed: Record<string, string>;
  /** Hub did not answer for these: looked up on QDN before they are sent again. */
  unsure: string[];
  /** The request in flight. */
  pending: string[];
  batch: { at: number; of: number };
  /** null: nothing is under way. */
  busy: 'checking' | 'room' | 'preparing' | 'sending' | null;
  /** The shares the published collection lists; null until it went through. */
  listed: string[] | null;
  /** What a Stop in GO took back: QDN lists it, but not as sent since. */
  staleUntil: Record<string, number>;
  /** Why it stopped. */
  note: { tone: 'info' | 'danger'; text: string } | null;
}

export const newShareState = (plan: SharePlan): ShareState => ({
  plan,
  statuses: {},
  failed: {},
  unsure: [],
  pending: [],
  batch: { at: 0, of: 1 },
  busy: null,
  listed: null,
  staleUntil: {},
  note: null,
});

/** A share as it is sent. */
export const plannedShare = (
  s: BuiltShare,
  cover: string | null,
  count: number
): PlannedShare => ({
  identifier: s.identifier,
  title: s.title,
  cover,
  count,
  parts: s.thumb ? [...s.files, s.thumb] : s.files,
  document: { ...s.document, data64: toBase64(JSON.stringify(s.body)) },
});

export const isShared = (s: ShareState, r: PublishResource): boolean => {
  const key = resourceKey(r);
  return Boolean(s.statuses[key]?.processed) && !s.failed[key];
};

const collectionKey = (p: SharePlan): string | null =>
  p.collection &&
  resourceKey({
    service: 'DOCUMENT',
    name: p.name,
    identifier: p.collection.identifier,
  });

/** The shares people can open: their documents are up. */
const openShares = (s: ShareState): PlannedShare[] =>
  s.plan.shares.filter((x) => isShared(s, x.document));

/** The collection lists every share. */
export const isCollected = (s: ShareState): boolean =>
  !s.plan.collection ||
  s.plan.shares.every((x) => s.listed?.includes(x.identifier));

export const isShareDone = (s: ShareState): boolean =>
  s.plan.shares.every((x) =>
    [...x.parts, x.document].every((r) => isShared(s, r))
  ) && isCollected(s);

/** Something of it went out: leaving now leaves it as it is. */
export const isShareBegun = (s: ShareState): boolean =>
  Object.values(s.statuses).some((x) => x.processed) || s.unsure.length > 0;

/**
 * What is still to send, by request. A collection that is there already goes alone, after all the
 * rest: it is read again right before. `null` stands for the collection.
 */
export function shareRequests(s: ShareState): (PublishResource | null)[][] {
  const groups = s.plan.shares.flatMap((x) => {
    const parts = x.parts.filter((r) => !isShared(s, r));
    // The picture is small: it goes with the document, where there is room for both.
    const picture = parts.filter((r) => r.service === 'THUMBNAIL');
    return [
      ...parts.filter((r) => r.service !== 'THUMBNAIL').map((r) => [r]),
      [...picture, ...(isShared(s, x.document) ? [] : [x.document])],
    ];
  });
  const requests: (PublishResource | null)[][] = packRequests(groups);
  if (isCollected(s)) return requests;
  const last = requests[requests.length - 1];
  if (s.plan.collection?.isNew && last && last.length < 20) last.push(null);
  else requests.push([null]);
  return requests;
}

/** A document is held back when one of its files did not go through in an earlier request. */
export const readyToSend = (s: ShareState, r: PublishResource): boolean => {
  const share = s.plan.shares.find((x) => x.document === r);
  return (
    !share || !share.parts.some((part) => Boolean(s.failed[resourceKey(part)]))
  );
};

/** The shares a collection sent with these resources lists. */
export const collectedWith = (
  s: ShareState,
  batch: readonly PublishResource[]
): PlannedShare[] => {
  const open = openShares(s);
  return s.plan.shares.filter(
    (x) => open.includes(x) || batch.includes(x.document)
  );
};

/** What Hub's answer to a request of `keys` leaves. `goOn`: the next one can follow. */
export function afterShareRequest(
  s: ShareState,
  keys: string[],
  outcome: PublishOutcome,
  listed: string[],
  now = Date.now()
): { state: ShareState; goOn: boolean } {
  const own = collectionKey(s.plan);
  const idle = { ...s, busy: null, pending: [] };
  const settled = (through: string[], failed: Record<string, string>) => ({
    ...idle,
    statuses: { ...omit(s.statuses, keys), ...processed(through) },
    failed: { ...omit(s.failed, keys), ...failed },
    listed: own && through.includes(own) ? listed : s.listed,
  });
  const all = (why: string, of = keys) =>
    Object.fromEntries(of.map((k) => [k, why]));
  if (outcome.ok) return { state: settled(keys, {}), goOn: true };
  if (outcome.cancelled) {
    // GO deletes the data of what went through before a Stop: that is sent again too.
    const taken = sentBeforeStop(keys, outcome.failed, (k) =>
      Boolean(s.statuses[k]?.processed)
    );
    return {
      goOn: false,
      state: {
        ...settled([], all(t('Cancelled'))),
        staleUntil: {
          ...s.staleUntil,
          ...Object.fromEntries(taken.map((k) => [k, now])),
        },
        note: { tone: 'info', text: t('Sharing on Q-Share was cancelled.') },
      },
    };
  }
  const failed = Object.keys(outcome.failed);
  if (failed.length)
    return {
      goOn: true,
      state: settled(
        keys.filter((k) => !outcome.failed[k]),
        outcome.failed
      ),
    };
  const confirmed = keys.filter((k) => s.statuses[k]?.processed);
  const rest = keys.filter((k) => !confirmed.includes(k));
  const { timedOut, message } = outcome;
  return {
    goOn: false,
    state: {
      ...settled(
        confirmed,
        all(
          timedOut ? t('No answer from {host} yet', { host: HOST }) : message,
          rest
        )
      ),
      // (The collection is read again anyway.)
      unsure: timedOut ? rest.filter((k) => k !== own) : [],
      note: {
        tone: 'danger',
        text: timedOut
          ? t(
              '{host} did not answer in time. It may still be publishing: wait a few minutes, then press Check again.',
              { host: HOST }
            )
          : message,
      },
    },
  };
}

/** What sending needs of the window and the node. */
export interface SharePorts {
  get: () => ShareState;
  set: (s: ShareState) => void;
  /** False once the window is closing: then nothing more is sent. */
  mayGoOn: () => Promise<boolean>;
  /** Waits until the account has room for so many transactions; false when it did not come. */
  room: (n: number, onWait: () => void) => Promise<boolean>;
  publish: (
    resources: PublishResource[],
    onStatus: (key: string, s: ResourceStatus) => void
  ) => Promise<PublishOutcome>;
  lookUp: (
    resources: PublishResource[],
    after: Record<string, number>
  ) => Promise<{ found: Set<string>; unknown: string[] }>;
  collectionNow: (
    name: string,
    identifier: string
  ) => Promise<{ body: CollectionBody; description: string | null }>;
  /** The collection went through, as it is now. */
  onCollection: (identifier: string, body: CollectionBody) => void;
}

/** Sends all that is not up yet. Ends when it is done, or stopped (`note` says why). */
export async function sendShares(p: SharePorts): Promise<void> {
  const patch = (x: Partial<ShareState>) => p.set({ ...p.get(), ...x });
  const { plan } = p.get();
  patch({ note: null, busy: 'checking', pending: [] });
  const all = plan.shares.flatMap((x) => [...x.parts, x.document]);
  const { unsure, staleUntil } = p.get();
  if (unsure.length) {
    const { found, unknown } = await p.lookUp(
      all.filter((r) => unsure.includes(resourceKey(r))),
      staleUntil
    );
    const s = p.get();
    patch({
      unsure: unknown,
      statuses: { ...s.statuses, ...processed([...found]) },
      failed: omit(s.failed, [...found]),
    });
    if (unknown.length) {
      patch({
        busy: null,
        note: {
          tone: 'danger',
          text: t(
            'Your node could not say what is already on QDN, so nothing was sent again. Wait a moment, then press Check again.'
          ),
        },
      });
      return;
    }
  }
  // What failed before gets a new try.
  patch({ failed: {} });
  const requests = shareRequests(p.get());
  for (const [at, planned] of requests.entries()) {
    patch({
      batch: { at, of: requests.length },
      busy: 'preparing',
      pending: [],
    });
    const batch = planned.filter(
      (r): r is PublishResource => r !== null && readyToSend(p.get(), r)
    );
    let made: { body: CollectionBody; shares: PlannedShare[] } | null = null;
    if (planned.includes(null) && plan.collection) {
      const { identifier, isNew, body } = plan.collection;
      const shares = collectedWith(p.get(), batch);
      const items = shares.map((x) => ({
        name: plan.name,
        identifier: x.identifier,
      }));
      try {
        const now =
          isNew && body
            ? { body, description: null }
            : await p.collectionNow(plan.name, identifier);
        if (!isNew && hasShares(now.body, items) && items.length) {
          // Sent before, and Hub never said so.
          patch({ listed: shares.map((x) => x.identifier) });
        } else if (items.length) {
          const next = withShares(now.body, items, Date.now());
          made = { body: next, shares };
          batch.push({
            ...collectionDocument({
              name: plan.name,
              identifier,
              body: next,
              description: now.description,
            }),
            data64: toBase64(JSON.stringify(next)),
          });
        }
      } catch (e) {
        const key = collectionKey(plan)!;
        const why = e instanceof Error ? e.message : String(e);
        patch({
          failed: { ...p.get().failed, [key]: why },
          note: { tone: 'danger', text: why },
        });
      }
    }
    if (!batch.length) continue;
    if (!(await p.mayGoOn())) return;
    if (!(await p.room(batch.length, () => patch({ busy: 'room' })))) {
      patch({
        busy: null,
        note: {
          tone: 'danger',
          text: t(
            'The network is busy confirming earlier transactions. Try again in a few minutes.'
          ),
        },
      });
      return;
    }
    if (!(await p.mayGoOn())) return;
    const keys = batch.map(resourceKey);
    patch({
      busy: 'sending',
      pending: keys,
      statuses: omit(p.get().statuses, keys),
    });
    const outcome = await p.publish(batch, (key, st) =>
      patch({ statuses: { ...p.get().statuses, [key]: st } })
    );
    const { state, goOn } = afterShareRequest(
      p.get(),
      keys,
      outcome,
      made?.shares.map((x) => x.identifier) ?? []
    );
    p.set(state);
    const own = collectionKey(plan);
    if (made && own && state.statuses[own]?.processed && !state.failed[own])
      p.onCollection(plan.collection!.identifier, made.body);
    if (!goOn) return;
  }
  patch({ busy: null, pending: [] });
}
