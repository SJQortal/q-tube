// Likes and dislikes of comments: how they are stored, who voted what, and the order they give.
// Nothing here reads, sends or touches React (scripts/test-comment-votes.mjs tests it).
//
//   like      DOCUMENT hash("like", 14) + hash(the comment's identifier, 14): Torq's own like, so it
//             shows in both apps; taken back by publishing "D" over it (revSocialFormat.ts)
//   dislike   CHAIN_COMMENT qtube_comment_dislike_{S}_{C}, with the body of Q-Tube's video likes:
//             {"likeType":"DISLIKE"}, and {"likeType":"NEUTRAL"} once taken back. S is the key of the
//             thread and C that of the comment, so one search finds all dislikes of a thread.
import { rowKey, type QComment } from './commentTree.ts';
import { LIKED64, revLikeId, UNLIKED64, utf8Base64 } from './revSocialFormat.ts';
import { parseCommentIdentifier } from './tqc1.ts';
import type { LikeType } from './types';

const DISLIKE_PREFIX = 'qtube_comment_dislike_';
export const dislikePrefix = (S: string) => `${DISLIKE_PREFIX}${S}_`;
/** 51 characters (a node takes 64). */
export const dislikeIdentifier = (S: string, C: string) => dislikePrefix(S) + C;
/** Null for anything else: a search also finds identifiers that only look like one. */
export function parseDislikeIdentifier(identifier: string): { S: string; C: string } | null {
  const m = /^qtube_comment_dislike_([0-9a-f]{16})_([a-z0-9]{12})$/.exec(identifier);
  return m && { S: m[1], C: m[2] };
}

/** A comment as its votes need it. */
export interface VoteTarget {
  /** The thread it is in, and its own key there. */
  S: string;
  C: string;
  /** The identifier its likes have. */
  likeId: string;
}
/** `S`: the thread it is read in. A shared comment names its own; an older one does not (its key is made from who wrote it and its identifier). */
export const voteTarget = (c: Pick<QComment, 'identifier' | 'key' | 'legacy'>, S: string): VoteTarget => ({
  S: (!c.legacy && parseCommentIdentifier(c.identifier)?.S) || S,
  C: c.key,
  likeId: revLikeId(c.identifier),
});

// ---------------------------------------------------------------- who voted what

export interface Voter {
  name: string;
  at: number;
}
/** A vote sent from here: what the name says since then. */
export interface SentVote extends Voter {
  type: LikeType;
}
/** What is published under a name and not taken back. */
export interface Live {
  like: boolean;
  dislike: boolean;
}
export interface Tally {
  likes: number;
  dislikes: number;
  mine: LikeType;
  live: Live;
}

/**
 * The votes of a comment, one per name: of a like and a dislike the newer one counts. `likes` and
 * `dislikes` are those that are not taken back; `sent` are the ones sent from here, which count
 * until the node lists something newer. `me`: whose vote is `mine`.
 */
export function tally(likes: readonly Voter[], dislikes: readonly Voter[], sent: readonly SentVote[], me: string | null): Tally {
  const by = new Map<string, { like?: number; dislike?: number }>();
  const add = (kind: 'like' | 'dislike', { name, at }: Voter) => {
    const key = name.trim().toLowerCase();
    const v = by.get(key) ?? {};
    v[kind] = Math.max(v[kind] ?? 0, at);
    by.set(key, v);
  };
  likes.forEach((v) => add('like', v));
  dislikes.forEach((v) => add('dislike', v));
  for (const s of [...sent].sort((a, b) => a.at - b.at)) {
    const key = s.name.trim().toLowerCase();
    const v = by.get(key);
    if (s.at < Math.max(v?.like ?? 0, v?.dislike ?? 0)) continue;
    by.set(key, s.type === 'LIKE' ? { like: s.at } : s.type === 'DISLIKE' ? { dislike: s.at } : {});
  }
  const typeOf = (v?: { like?: number; dislike?: number }): LikeType => (v?.like === undefined && v?.dislike === undefined ? 'NEUTRAL' : (v.like ?? -1) >= (v.dislike ?? -1) ? 'LIKE' : 'DISLIKE');
  const types = [...by.values()].map(typeOf);
  const mine = me === null ? undefined : by.get(me.trim().toLowerCase());
  return {
    likes: types.filter((t) => t === 'LIKE').length,
    dislikes: types.filter((t) => t === 'DISLIKE').length,
    mine: typeOf(mine),
    live: { like: mine?.like !== undefined, dislike: mine?.dislike !== undefined },
  };
}

/** What a name publishes to vote `type`: what is there of the other vote is taken back with it. Nothing when it is like that already. */
export function voteResources(t: VoteTarget, live: Live, type: LikeType): { service: string; identifier: string; data64: string; filename?: string }[] {
  const like = (on: boolean) => ({ service: 'DOCUMENT', identifier: t.likeId, data64: on ? LIKED64 : UNLIKED64 });
  const dislike = (on: boolean) => ({ service: 'CHAIN_COMMENT', identifier: dislikeIdentifier(t.S, t.C), data64: utf8Base64(JSON.stringify({ likeType: on ? 'DISLIKE' : 'NEUTRAL' })), filename: 'like_metadata.json' });
  return [
    ...(live.like !== (type === 'LIKE') ? [like(type === 'LIKE')] : []),
    ...(live.dislike !== (type === 'DISLIKE') ? [dislike(type === 'DISLIKE')] : []),
  ];
}

// ---------------------------------------------------------------- which are read, and the order

/** Comments whose votes show: not deleted, from a channel you hid, or still on their way. */
const votable = (c: QComment) => !c.deleted && !c.muted && !c.state;

/**
 * The comments whose likes are read, those that decide the order first. Each takes a search, so of
 * a very long thread only `most`: the comments of the first page (`first`), then the newest ones and
 * answers. The others show no count, and keep the place of a comment without votes, until they are
 * among those; voting on one reads its votes first.
 */
export function votesToRead(items: readonly QComment[], first: number, most: number): { top: QComment[]; rest: QComment[] } {
  const all: QComment[] = [];
  const walk = (list: readonly QComment[]) =>
    list.forEach((c) => {
      if (votable(c)) all.push(c);
      walk(c.replies);
    });
  walk(items);
  const picked = new Set(all.length <= most ? all : items.slice(0, first).filter(votable));
  if (all.length > most) for (const c of [...all].sort((a, b) => b.created - a.created)) if (picked.size < most) picked.add(c);
  const top = items.filter((c) => picked.has(c));
  const isTop = new Set(top);
  return { top, rest: [...picked].filter((c) => !isTop.has(c)) };
}

/**
 * Likes minus dislikes of each comment of the list, by rowKey; 0 where the votes are not known.
 * A copy under another name with the same identifier has the same likes: only the first one gets them.
 */
export function scoresOf(items: readonly QComment[], votes: (c: QComment) => { likes: number; dislikes: number } | null): Map<string, number> {
  const seen = new Set<string>();
  const out = new Map<string, number>();
  for (const c of [...items].sort((a, b) => a.created - b.created)) {
    const v = votable(c) && !seen.has(c.identifier) ? votes(c) : null;
    seen.add(c.identifier);
    out.set(rowKey(c), v ? v.likes - v.dislikes : 0);
  }
  return out;
}

/**
 * The list by score, the highest first; pinned ones stay in front, and equal ones as they were.
 * One that came later than the scores is among those without votes, and one of yours (`own`) at
 * the end, where it was posted.
 */
export function byScore(items: QComment[], scores: ReadonlyMap<string, number>, own: (name: string) => boolean): QComment[] {
  const at = new Map(items.map((c) => [c, scores.get(rowKey(c)) ?? (own(c.name) ? -Infinity : 0)]));
  return [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (at.get(a) === at.get(b) ? 0 : at.get(b)! - at.get(a)!));
}
