// Super Likes sent from here. Each shows from the press on, as a comment does (comments.ts): first
// the host is asked for the payment, then the message is published, and what became of it is said on
// its card. Money comes first: a press pays at most once, and what is paid is written down on this
// device before anything else can fail, so its message can still be published after Q-Tube was loaded
// again. A payment that is asked for is written down too: loaded again before the answer, its card says
// that it may have gone out, so that nobody pays twice unwarned. Only a press ever pays.
// Touches neither React nor the host or the node (scripts/test-superlikes.mjs tests it).
import type { Phrase } from './i18n.ts';
import type { SuperLike } from './types';

/** A Super Like counts when its message is published this soon after its payment, here and in older Q-Tubes. */
export const PUBLISH_WITHIN_MS = 180_000;
const KEY = 'qt.superlikes.paid.v1';
/** A paid one that nobody dealt with, or one whose payment is not known, is dropped after a day. */
const KEEP_PAID_MS = 24 * 3600_000;
/** One that went through shows until the node lists it, but not longer than this. */
const KEEP_SENT_MS = 3600_000;

export type OwnState =
  /** The host asks for the payment, or the payment is on its way. */
  | 'paying'
  | 'publishing'
  | 'sent'
  /** Declined or failed: nothing was paid. */
  | 'unpaid'
  /** The host gave no answer about the payment, or Q-Tube was closed before it. */
  | 'unknown'
  /** Paid, and its message is not published. */
  | 'unpublished';

interface Video {
  name: string;
  metadataId: string;
}

export interface NewSuperlike {
  /** On QDN. Made at the press: tried again it is written over, not there twice. */
  identifier: string;
  /** The account that pays, and the name of it that the Super Like is from. */
  address: string;
  name: string;
  video: Video;
  amount: number;
  comment: string;
}

export interface Payment {
  signature: string;
  at: number;
}

export interface OwnSuperlike extends NewSuperlike {
  /** When it was sent, or sent again. */
  at: number;
  state: OwnState;
  paid?: Payment;
  /** When its message was published. */
  created?: number;
  /** Why it did not go through; nothing when the user said no. */
  why?: Phrase;
  /** Q-Tube was closed while it was being published: whether it was is not known. */
  asked?: boolean;
}

/** Thrown by `pay` when no answer came: the payment may have gone out all the same. */
export class NoAnswer extends Error {}
/**
 * Whether the host's words about a payment mean that: the wait was over, or it sent the payment and
 * lost the node, or could not read what the node answered (Hub: "Transaction was not able to be
 * processed" when there was no reason in it, as with the error page of a public node's proxy).
 */
export const saysNoAnswer = (text: string): boolean => /timed out|timeout|failed to fetch|network ?error|load failed|not able to be processed|failed to parse response/i.test(text);

export interface SuperlikeHost {
  /** Asks the user for the payment and makes it. */
  pay(s: OwnSuperlike): Promise<Payment>;
  /** Asks the user and publishes the message. Gives back the time it has on QDN. */
  publish(s: OwnSuperlike & { paid: Payment }): Promise<number>;
  /** The account signed in now. */
  account(): string | null;
  isDecline(e: unknown): boolean;
  why(e: unknown): Phrase;
  /** Told of each step (paid, published, or not), before its card shows it. */
  told?(s: OwnSuperlike): void;
  /** Another window of Q-Tube has published a paid one, or given it up. */
  over?(s: OwnSuperlike): void;
}

const keyOf = (v: Video) => `${v.name.toLowerCase()}/${v.metadataId}`;

/** How long the message can still be published in time. None for one that was published too late, also when the clock here is behind the node's. */
export const timeLeft = (s: OwnSuperlike): number => (s.paid && s.created === undefined ? Math.max(0, s.paid.at + PUBLISH_WITHIN_MS - Date.now()) : 0);
/** Paid, but its message can no longer be shown as a Super Like. */
export const tooLate = (s: OwnSuperlike): boolean => s.state === 'unpublished' && timeLeft(s) <= 0;
/** On its way, or paid and still to be published: it counts already, and another one for the video waits for it. */
export const isUnderWay = (s: OwnSuperlike): boolean => s.state === 'paying' || s.state === 'publishing' || (s.state === 'unpublished' && !tooLate(s));

/** The same as the node will list it. */
export const asListed = (s: OwnSuperlike): SuperLike => ({ name: s.name, identifier: s.identifier, amount: s.amount, comment: s.comment, created: s.created ?? s.at, signature: s.paid?.signature ?? '' });
export const isSameSuperlike = (l: SuperLike, s: OwnSuperlike): boolean => (l.identifier === s.identifier && l.name.toLowerCase() === s.name.toLowerCase()) || (Boolean(l.signature) && l.signature === s.paid?.signature);

// ---------------------------------------------------------------- what is written down

/** The device's, which every app on the node writes to, and for when that is full the window's own: it lasts over a reload. */
const storages = (): Storage[] =>
  (['localStorage', 'sessionStorage'] as const).flatMap((which) => {
    try {
      const x = (globalThis as { localStorage?: Storage; sessionStorage?: Storage })[which];
      x?.getItem(KEY);
      return x ?? [];
    } catch {
      return [];
    }
  });
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Other apps on the node share this storage: what does not look like a Super Like that is or may be paid is left out. */
function read(text: string | null): OwnSuperlike[] {
  try {
    const list = JSON.parse(text || '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return (list as (Partial<OwnSuperlike> | null)[]).flatMap((s) => {
      const p = s?.paid;
      if (!s || !/^qtube_superlike_[^_]{20}_[^_]+$/.test(String(s.identifier)) || !str(s.address) || !str(s.name) || !str(s.video?.name) || !str(s.video.metadataId) || !num(s.amount) || typeof s.comment !== 'string') return [];
      if (p ? !str(p.signature) || p.signature.length <= 60 || !num(p.at) : (s.state !== 'paying' && s.state !== 'unknown') || !num(s.at)) return [];
      if (Date.now() - (p?.at ?? s.at!) > KEEP_PAID_MS) return [];
      return [{ identifier: s.identifier!, address: s.address, name: s.name, video: { name: s.video.name, metadataId: s.video.metadataId }, amount: s.amount, comment: s.comment, at: num(s.at) ? s.at : p!.at, state: p ? ('unpublished' as const) : ('unknown' as const), paid: p && { signature: p.signature, at: p.at }, created: num(s.created) ? s.created : undefined, asked: s.asked === true }];
    });
  } catch {
    return [];
  }
}
/** All that is written down. What is in both is newer in the window's own. */
const readAll = (): OwnSuperlike[] => [...new Map(storages().flatMap((x) => read(x.getItem(KEY))).map((s) => [s.identifier, s])).values()];

/** Writes `s` down as it is now; one that is over, or that nothing was paid for, is taken out. False when this browser keeps nothing. */
function write(s: OwnSuperlike, over = s.state === 'sent' || s.state === 'unpaid'): boolean {
  const list = readAll().filter((x) => x.identifier !== s.identifier);
  if (!over) list.push({ ...s, why: undefined, asked: s.asked || s.state === 'publishing' });
  let left = list.length > 0;
  for (const x of storages())
    try {
      if (left) x.setItem(KEY, JSON.stringify(list));
      else x.removeItem(KEY);
      left = false;
    } catch {
      // Full: the next one.
    }
  return !left;
}

// ---------------------------------------------------------------- those of this page

const NONE: OwnSuperlike[] = [];

export function ownSuperlikes(host: SuperlikeHost) {
  const all = new Map(readAll().map((s) => [s.identifier, s]));
  /** Those written down: gone from there, another window of Q-Tube has dealt with them. */
  const written = new Set(all.keys());
  const running = new Set<string>();
  const subs = new Set<() => void>();
  const views = new Map<string, OwnSuperlike[]>();

  function changed(): void {
    views.clear();
    subs.forEach((f) => f());
  }
  /** Tells once its time is over. Looked at each second: one long timer stands still while the computer sleeps. */
  function watchTime(s: OwnSuperlike): void {
    if (s.state !== 'unpublished' || tooLate(s)) return;
    const look = () => {
      if (all.get(s.identifier) !== s) return;
      if (tooLate(s)) changed();
      else watchTime(s);
    };
    const timer = setTimeout(look, Math.min(1000, timeLeft(s))) as unknown as { unref?: () => void };
    timer.unref?.();
  }
  function put(s: OwnSuperlike): OwnSuperlike {
    all.set(s.identifier, s);
    if (write(s)) written.add(s.identifier);
    watchTime(s);
    return s;
  }
  function remove(s: OwnSuperlike): void {
    all.delete(s.identifier);
    write(s, true);
  }
  all.forEach(watchTime);
  /** Nobody dealt with it for a day, or the node never listed it. */
  const isOver = (s: OwnSuperlike) => (s.state === 'sent' ? Date.now() - s.created! > KEEP_SENT_MS : Boolean(s.paid) && Date.now() - s.paid!.at > KEEP_PAID_MS);

  /** A video's Super Likes of an account that were sent from here, the newest first (the same list until something changes). */
  function own(address: string | null | undefined, video: Video | null): OwnSuperlike[] {
    if (!address || !video) return NONE;
    const key = `${address}|${keyOf(video)}`;
    let list = views.get(key);
    if (!list) {
      list = [...all.values()].filter((s) => s.address === address && keyOf(s.video) === keyOf(video) && !isOver(s)).sort((a, b) => b.at - a.at);
      views.set(key, list);
    }
    return list;
  }
  const waitsFor = (address: string | null | undefined, video: Video | null): boolean => own(address, video).some(isUnderWay);

  /** Whatever goes wrong there, a paid one is still published. */
  function tell(s: OwnSuperlike): void {
    try {
      host.told?.(s);
    } catch (e) {
      console.error(e);
    }
  }

  async function run(first: OwnSuperlike): Promise<void> {
    let s = first;
    const step = (next: OwnSuperlike) => {
      s = put(next);
      if (s.state !== 'publishing') running.delete(s.identifier);
      tell(s);
      changed();
    };
    running.add(s.identifier);
    if (!s.paid) {
      let paid: Payment;
      try {
        paid = await host.pay(s);
      } catch (e) {
        return step({ ...s, state: e instanceof NoAnswer ? 'unknown' : 'unpaid', why: host.isDecline(e) ? undefined : host.why(e) });
      }
      step({ ...s, paid, state: 'publishing' });
    }
    try {
      // Another account cannot publish it: it waits for its own.
      if (host.account() !== s.address) return step({ ...s, state: 'unpublished' });
      const created = await host.publish(s as OwnSuperlike & { paid: Payment });
      // Approved after its time was over, it is published but shown nowhere.
      const isLate = created - s.paid!.at > PUBLISH_WITHIN_MS;
      if (all.has(s.identifier)) step({ ...s, created, state: isLate ? 'unpublished' : 'sent' });
      else tell({ ...s, created, state: 'sent' });
    } catch (e) {
      // No longer there: the node lists it, so it did go out.
      if (all.has(s.identifier)) step({ ...s, state: 'unpublished', why: host.isDecline(e) ? undefined : host.why(e) });
    } finally {
      running.delete(s.identifier);
    }
  }

  /** `x` is there from here on, and paid for and published by itself. False when one for this video is still under way. */
  function send(x: NewSuperlike): boolean {
    if (all.has(x.identifier) || waitsFor(x.address, x.video)) return false;
    const s = put({ ...x, at: Date.now(), state: 'paying' });
    void run(s);
    changed();
    return true;
  }

  /**
   * Once more. One that is paid only has its message published, as long as that is of use; one that
   * is not asks for the payment again (`change`: with another amount, message or name).
   */
  function again(identifier: string, change?: Pick<NewSuperlike, 'amount' | 'comment' | 'name'>): boolean {
    const s = all.get(identifier);
    if (!s || running.has(identifier) || s.state === 'sent' || host.account() !== s.address) return false;
    if (s.paid ? tooLate(s) : waitsFor(s.address, s.video)) return false;
    const next = put({ ...s, ...(s.paid ? { state: 'publishing' as const } : { ...change, state: 'paying' as const, at: Date.now() }), why: undefined });
    void run(next);
    changed();
    return true;
  }

  /** Takes one away that is not under way: given up, or posted as a comment instead. */
  function drop(identifier: string): void {
    const s = all.get(identifier);
    if (!s || running.has(identifier)) return;
    remove(s);
    changed();
  }

  /** What the node lists for a video, and those sent from here that it does not list yet. One that it lists went through, whatever the host said. */
  function withSent(video: Video, listed: SuperLike[]): SuperLike[] {
    const here = [...all.values()].filter((s) => keyOf(s.video) === keyOf(video));
    const there = here.filter((s) => listed.some((l) => isSameSuperlike(l, s)));
    there.forEach(remove);
    if (there.length) {
      views.clear();
      // Told once the list with them is in place: a page drawn between the two would have them nowhere.
      setTimeout(() => subs.forEach((f) => f()), 0);
    }
    const sent = here.filter((s) => s.state === 'sent' && !there.includes(s) && !isOver(s));
    return sent.length ? [...sent.map(asListed), ...listed].sort((a, b) => b.created - a.created) : listed;
  }

  // Another window of Q-Tube wrote: what it has dealt with goes here too, and what it could not publish shows.
  globalThis.addEventListener?.('storage', (e) => {
    const { key, oldValue } = e as StorageEvent;
    // Another app emptied the storage they all share: what is or may be paid is written down again.
    if (key === null) return all.forEach((s) => write(s) && written.add(s.identifier));
    if (key !== KEY) return;
    const kept = readAll();
    const isKept = (s: OwnSuperlike) => kept.some((k) => k.identifier === s.identifier && !k.paid === !s.paid);
    for (const s of [...all.values()]) if ((s.state === 'unpublished' || s.state === 'unknown') && written.has(s.identifier) && !running.has(s.identifier) && !isKept(s)) all.delete(s.identifier);
    for (const s of kept)
      if (s.paid && !all.has(s.identifier) && !s.asked) {
        all.set(s.identifier, s);
        written.add(s.identifier);
        watchTime(s);
      }
    changed();
    read(oldValue).forEach((s) => s.paid && !isKept(s) && host.over?.(s));
  });

  return {
    own,
    waitsFor,
    send,
    again,
    drop,
    withSent,
    /** Told when any of them changes. */
    onChange(cb: () => void): () => void {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
  };
}
