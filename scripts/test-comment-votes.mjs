// Likes and dislikes of comments (src/qt/lib/voteFormat.ts): the identifiers, one vote per name,
// what is published for a change of it, and the order. The like identifiers are of likes that Torq
// published for these comments (read from a Qortal node on 2026-12-26).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-comment-votes.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { olderCommentKey } from '../src/qt/lib/tqc1.ts';
import * as v from '../src/qt/lib/voteFormat.ts';

const S = '950e1af06ce95076';
const comment = (name, C, more = {}) => ({ name, identifier: `tqc1-${S}-0-${C}`, key: C, legacy: false, created: 0, deleted: false, pinned: false, replies: [], ...more });
const text = (r) => Buffer.from(r.data64, 'base64').toString();

test('the like of a comment has the identifier Torq gives it', () => {
  const t = v.voteTarget({ identifier: 'tqc1-950e1af06ce95076-1fcc11a4418c-qapmol62g37m', key: 'qapmol62g37m', legacy: false }, 'f'.repeat(16));
  // (igorcoin's like.) The thread is the comment's own, not the page's.
  assert.deepEqual(t, { S, C: 'qapmol62g37m', likeId: 'x9qg7nNIUHvVitRHbG.BhT1PXVlq' });
});

test('an older comment is liked by its identifier, and disliked by its key in the thread', () => {
  const identifier = 'qc_v1_qtube_nUZsfSuDHoG.Q9zC0uaf_reply_rZ3A5G_wLmM9ll';
  const key = olderCommentKey('BLOG_COMMENT', 'WINNER', identifier);
  const t = v.voteTarget({ identifier, key, legacy: true }, S);
  assert.equal(t.S, S);
  assert.equal(t.C, key);
  assert.match(t.likeId, /^x9qg7nNIUHvVit.{14}$/);
  assert.deepEqual(v.parseDislikeIdentifier(v.dislikeIdentifier(t.S, t.C)), { S, C: key });
});

test('dislike identifiers fit, start with the thread and are read exactly', () => {
  const id = v.dislikeIdentifier(S, 'qapmol62g37m');
  assert.equal(id, `qtube_comment_dislike_${S}_qapmol62g37m`);
  assert.ok(id.startsWith(v.dislikePrefix(S)) && id.length <= 64);
  for (const bad of [`${id}x`, `x${id}`, id.toUpperCase(), v.dislikePrefix(S), id.replace('_qap', '-qap')]) assert.equal(v.parseDislikeIdentifier(bad), null);
});

test('one vote per name: of a like and a dislike the newer one counts', () => {
  const likes = [{ name: 'Ann', at: 10 }, { name: 'Bob', at: 30 }, { name: 'Cid', at: 5 }];
  const dislikes = [{ name: 'ann', at: 20 }, { name: 'Bob', at: 20 }];
  assert.deepEqual(v.tally(likes, dislikes, [], 'ANN'), { likes: 2, dislikes: 1, mine: 'DISLIKE', live: { like: true, dislike: true } });
  assert.deepEqual(v.tally(likes, dislikes, [], 'Dora'), { likes: 2, dislikes: 1, mine: 'NEUTRAL', live: { like: false, dislike: false } });
  assert.equal(v.tally(likes, dislikes, [], null).mine, 'NEUTRAL');
});

test('a vote sent from here counts until the node lists a newer one', () => {
  const likes = [{ name: 'Ann', at: 10 }];
  const sent = (type, at) => [{ name: 'Ann', type, at }];
  assert.deepEqual(v.tally([], [], sent('LIKE', 20), 'Ann'), { likes: 1, dislikes: 0, mine: 'LIKE', live: { like: true, dislike: false } });
  assert.deepEqual(v.tally(likes, [], sent('DISLIKE', 20), 'Ann'), { likes: 0, dislikes: 1, mine: 'DISLIKE', live: { like: false, dislike: true } });
  assert.deepEqual(v.tally(likes, [], sent('NEUTRAL', 20), 'Ann'), { likes: 0, dislikes: 0, mine: 'NEUTRAL', live: { like: false, dislike: false } });
  assert.equal(v.tally(likes, [], sent('NEUTRAL', 5), 'Ann').mine, 'LIKE');
});

test('what a vote publishes', () => {
  const t = { S, C: 'qapmol62g37m', likeId: 'L' };
  const said = (live, type) => v.voteResources(t, live, type).map((r) => [r.service, r.identifier, text(r)]);
  const D = v.dislikeIdentifier(S, 'qapmol62g37m');
  const none = { like: false, dislike: false };
  assert.deepEqual(said(none, 'LIKE'), [['DOCUMENT', 'L', 'this post has been liked']]);
  assert.deepEqual(said(none, 'DISLIKE'), [['CHAIN_COMMENT', D, '{"likeType":"DISLIKE"}']]);
  assert.deepEqual(said({ like: true, dislike: false }, 'NEUTRAL'), [['DOCUMENT', 'L', 'D']]);
  assert.deepEqual(said({ like: false, dislike: true }, 'NEUTRAL'), [['CHAIN_COMMENT', D, '{"likeType":"NEUTRAL"}']]);
  assert.deepEqual(said({ like: true, dislike: false }, 'DISLIKE'), [['DOCUMENT', 'L', 'D'], ['CHAIN_COMMENT', D, '{"likeType":"DISLIKE"}']]);
  assert.deepEqual(said({ like: false, dislike: true }, 'LIKE'), [['DOCUMENT', 'L', 'this post has been liked'], ['CHAIN_COMMENT', D, '{"likeType":"NEUTRAL"}']]);
  // Both are there: only the other one is taken back, or both.
  assert.deepEqual(said({ like: true, dislike: true }, 'LIKE'), [['CHAIN_COMMENT', D, '{"likeType":"NEUTRAL"}']]);
  assert.equal(said({ like: true, dislike: true }, 'NEUTRAL').length, 2);
  assert.deepEqual(said({ like: true, dislike: false }, 'LIKE'), []);
});

test('best first, equal ones as they were, below zero last; pinned stay in front', () => {
  const list = [comment('A', 'a', { pinned: true }), comment('B', 'b'), comment('C', 'c'), comment('D', 'd'), comment('E', 'e'), comment('F', 'f')];
  const votes = { a: [0, 1], b: [0, 2], d: [3, 1], e: [5, 0], f: [2, 0] };
  const scores = v.scoresOf(list, (c) => (votes[c.key] ? { likes: votes[c.key][0], dislikes: votes[c.key][1] } : null));
  const order = (items) => v.byScore(items, scores, (n) => n === 'Me').map((c) => c.key).join('');
  assert.equal(order(list), 'aedfcb');
  // Later: another one goes among those without votes, yours to the end.
  assert.equal(order([...list, comment('G', 'g'), comment('Me', 'm')]), 'aedfcgbm');
});

test('deleted comments have no score, and a copy of an identifier gets none of its likes', () => {
  const list = [comment('Copy', 'a', { created: 9 }), comment('A', 'a', { created: 1 }), comment('B', 'b', { deleted: true })];
  assert.deepEqual([...v.scoresOf(list, () => ({ likes: 4, dislikes: 0 })).values()].sort(), [0, 0, 4]);
});

test('of a very long thread: the first page, then the newest, answers too', () => {
  const list = Array.from({ length: 10 }, (_, i) => comment('N', String(i), { created: i }));
  list[0].replies = [comment('R', 'r', { created: 50 })];
  list[1].deleted = true;
  list[2].state = 'sending';
  const keys = (x) => x.map((c) => c.key).join('');
  const all = v.votesToRead(list, 4, 99);
  assert.deepEqual([keys(all.top), keys(all.rest)], ['03456789', 'r']);
  const some = v.votesToRead(list, 4, 5);
  assert.deepEqual([keys(some.top), keys(some.rest)], ['0389', 'r']);
});
