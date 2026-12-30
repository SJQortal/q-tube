// Reads and sends the likes and dislikes of comments (their format is in voteFormat.ts).
// They are read after the comments and never hold them up: one search for the dislikes of a thread,
// one for the likes of each comment, few at a time. What was read is kept while Q-Tube is open, for
// every list that shows the comment; a search that failed leaves what was known, or nothing.
import type { QComment } from './commentTree.ts';
import { limiter, Lru, qr, search } from './core';
import { t } from './i18n.ts';
import { likeTypeOf } from './likeIndex';
import { likersFromRows } from './revSocialFormat.ts';
import { asName, isMine, publish, rowText } from './service';
import type { LikeType } from './types';
import { dislikePrefix, parseDislikeIdentifier, tally, voteResources, voteTarget, type SentVote, type Tally, type Voter, type VoteTarget } from './voteFormat.ts';

/** Read again after this, when the comments are. */
const TTL = 2 * 60_000;
/** After a search that failed, while the comments still show; the last one again and again. */
const RETRY_MS = [4_000, 15_000, 60_000, 5 * 60_000];
/** The newest dislikes of a thread that are read. */
const DISLIKES_MOST = 500;
/** One of the page's searches is always left for the rest of the page. */
const slot = limiter(2, true);

const likeReads = new Lru<string, { likers: Voter[]; at: number }>(2000);
interface Dislikes {
  /** Who dislikes, by the comment's key. */
  by: Map<string, Voter[]>;
  /** Comments with a dislike (or one taken back) that the node could not give, when nothing was known of them. */
  unread: Set<string>;
  /** Read again at once: the node could not give one of them. */
  missing: boolean;
  at: number;
}
const dislikeReads = new Lru<string, Dislikes>(60);
/** When a search failed last, by thread or like identifier. */
const failedAt = new Lru<string, number>(2000);
const recent = (r?: { at: number }) => Boolean(r && Date.now() - r.at < TTL);
const fresh = (r?: { at: number; missing?: boolean }) => recent(r) && !r?.missing;

const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
/** Told when anything known about votes changes. */
export function onVotes(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

async function readLikes(likeId: string): Promise<void> {
  if (fresh(likeReads.get(likeId))) return;
  const at = Date.now();
  // It also finds identifiers that contain this one: likersFromRows keeps only this one.
  const rows = await search({ service: 'DOCUMENT', identifier: likeId, limit: 0 });
  likeReads.set(likeId, { likers: likersFromRows(rows, likeId), at });
  changed();
}

async function readDislikes(S: string): Promise<void> {
  if (fresh(dislikeReads.get(S))) return;
  const at = Date.now();
  const rows = await search({ service: 'CHAIN_COMMENT', identifier: dislikePrefix(S), prefix: true, limit: DISLIKES_MOST, reverse: true });
  const by: Dislikes['by'] = new Map();
  const absent = new Set<string>();
  await Promise.all(
    rows.map(async (r) => {
      const id = parseDislikeIdentifier(r.identifier);
      if (id?.S !== S) return;
      const text = await rowText('CHAIN_COMMENT', r);
      if (text === null) absent.add(id.C);
      else if (likeTypeOf(text) === 'DISLIKE') by.set(id.C, [...(by.get(id.C) ?? []), { name: r.name, at: r.updated ?? r.created }]);
    }),
  );
  // Those keep what was known of them.
  const was = dislikeReads.get(S);
  const unread = new Set([...absent].filter((C) => !was || was.unread.has(C)));
  for (const C of absent) if (!unread.has(C)) by.set(C, was!.by.get(C) ?? []);
  dislikeReads.set(S, { by, unread, missing: absent.size > 0, at });
  changed();
  if (absent.size) throw new Error('Some votes are not on your node yet.');
}

/** Reads the dislikes of these threads and then the likes of these comments, in this order; what is known and recent is not asked for again. */
export async function readVotes(threads: string[], comments: VoteTarget[], signal: AbortSignal): Promise<void> {
  const noted = (key: string, read: (key: string) => Promise<void>) => () =>
    read(key).catch((err) => {
      failedAt.set(key, Date.now());
      changed();
      throw err;
    });
  let jobs = [...threads.map((S) => noted(S, readDislikes)), ...comments.map((t) => noted(t.likeId, readLikes))];
  for (let n = 0; ; n++) {
    const done = await Promise.allSettled(jobs.map((job) => slot(async () => (signal.aborted ? undefined : job()))));
    jobs = jobs.filter((_, i) => done[i].status === 'rejected');
    if (signal.aborted || !jobs.length) return;
    await new Promise((r) => setTimeout(r, RETRY_MS[Math.min(n, RETRY_MS.length - 1)]));
  }
}

/** A thread as it is opened now (for votesKnown). */
export interface Visit {
  S: string;
  at: number;
}
export const visit = (S: string): Visit => ({ S, at: Date.now() });

/**
 * Whether all votes of these are known, so that they can be put in order. Those of an earlier visit
 * count only where they could not be read again since the thread was `opened`.
 */
export function votesKnown(threads: string[], comments: VoteTarget[], opened: Visit): boolean {
  const good = (key: string, r?: { at: number }) => Boolean(r && (r.at > opened.at - TTL || (failedAt.get(key) ?? 0) >= opened.at));
  return threads.every((S) => dislikeReads.get(S)?.unread.size === 0 && good(S, dislikeReads.get(S))) && comments.every((t) => good(t.likeId, likeReads.get(t.likeId)));
}

// ---------------------------------------------------------------- sent from here

/** A vote sent from here counts this long, unless the node lists a newer one; also after a reload, so that nobody pays for it twice. */
const SENT_KEEP = 30 * 60_000;
const SENT_KEY = 'qt.comment-votes-sent';
interface Sent extends SentVote {
  likeId: string;
}
function keptSent(): Sent[] {
  try {
    return (JSON.parse(localStorage.getItem(SENT_KEY) || '[]') as Sent[]).filter((s) => Date.now() - s.at < SENT_KEEP);
  } catch {
    return [];
  }
}
let sent: Sent[] = keptSent();
const sameVoter = (a: Sent, b: Sent) => a.likeId === b.likeId && a.name.toLowerCase() === b.name.toLowerCase();
function noteSent(vote: Sent): void {
  // With those sent from another tab meanwhile. One per comment and name: the newest.
  const all = [vote, ...sent, ...keptSent()].sort((a, b) => b.at - a.at);
  sent = all.filter((s, i) => all.findIndex((o) => sameVoter(o, s)) === i);
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify(sent.filter((s) => Date.now() - s.at < SENT_KEEP)));
  } catch {
    /* storage unavailable: until Q-Tube is reloaded */
  }
}
/** Votes the host is asking about or sending: shown as they will be. */
const saving = new Map<string, LikeType>();
const savingKey = (t: VoteTarget, name: string) => `${t.likeId}/${name.toLowerCase()}`;

export interface VoteState extends Tally {
  /** The node's votes are known (else there are only those sent from here). */
  known: boolean;
  saving: boolean;
}

function now(t: VoteTarget, name: string | null): VoteState {
  const l = likeReads.get(t.likeId);
  const d = dislikeReads.get(t.S);
  const known = Boolean(l && d && !d.unread.has(t.C));
  // Read since: the node's list has it, or something newer.
  const mine = sent.filter((s) => s.likeId === t.likeId && (Date.now() - s.at < SENT_KEEP || (l?.at ?? 0) < s.at));
  return { ...tally(known ? l!.likers : [], (known && d!.by.get(t.C)) || [], mine, name), known, saving: false };
}
/** A comment's votes as they show; `S` is the thread it shows in. */
export function voteState(c: QComment, S: string, name: string | null): VoteState {
  const t = voteTarget(c, S);
  const v = now(t, name);
  const to = name === null ? undefined : saving.get(savingKey(t, name));
  if (to === undefined) return v;
  const one = (type: LikeType) => (to === type ? 1 : 0) - (v.mine === type ? 1 : 0);
  return { ...v, likes: v.likes + one('LIKE'), dislikes: v.dislikes + one('DISLIKE'), mine: to, saving: true };
}

/**
 * Votes as the active name; NEUTRAL takes the vote back. It shows from the call on, and as before
 * when it was not published. Where the votes are not known, or not recent, they are read first: one
 * made in another app or on another device is then taken back with it, or not paid for again.
 */
export async function voteComment(c: QComment, S: string, type: LikeType): Promise<void> {
  const { name } = asName();
  if (type !== 'NEUTRAL' && isMine(c.name)) throw new Error(t('You cannot like your own comment.'));
  const at = voteTarget(c, S);
  const key = savingKey(at, name);
  if (saving.has(key)) return;
  saving.set(key, type);
  changed();
  try {
    const sure = () => now(at, name).known && recent(likeReads.get(at.likeId)) && recent(dislikeReads.get(at.S));
    if (!sure()) await Promise.allSettled([readDislikes(at.S), readLikes(at.likeId)]);
    if (!sure()) throw new Error(t('The votes of this comment did not load. Try again in a minute.'));
    const resources = voteResources(at, now(at, name).live, type).map((r) => ({ name, ...r }));
    if (!resources.length) return;
    if (resources.length === 1) await publish(resources[0]);
    else await qr({ action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources });
    noteSent({ likeId: at.likeId, name, type, at: Date.now() });
  } finally {
    saving.delete(key);
    changed();
  }
}
