// The peers on the loading screen (src/qt/lib/peers.ts).
// Run: node --experimental-strip-types --test scripts/test-peers.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  missingNow,
  peersLine,
  peerWords,
  PeerWatch,
} from '../src/qt/lib/peers.ts';
import { StartClock } from '../src/qt/lib/startWait.ts';

const T = 1_700_000_000_000;
const peer = (id, chunksReceived, more = {}) => ({
  id,
  speed: 'HIGH',
  isDirect: true,
  chunksAvailable: 100,
  chunksReceived,
  ...more,
});

test('those that sent the most come first, and each is in it once', () => {
  const watch = new PeerWatch();
  watch.note([peer('a', 0), peer('b', 5), peer('c', 9), peer('b', 5)], T);
  assert.deepEqual(
    watch.peers.map((p) => p.id),
    ['c', 'b', 'a']
  );
});

test('it is sending while pieces come, and for some seconds after', () => {
  const watch = new PeerWatch();
  const isSending = () => watch.peers.find((p) => p.id === 'a').isSending;
  watch.note([peer('a', 0)], T);
  assert.equal(isSending(), false, 'nothing came yet, whatever its speed');
  watch.note([peer('a', 1)], T + 1500);
  assert.equal(isSending(), true);
  watch.note([peer('a', 1)], T + 6000);
  assert.equal(isSending(), true);
  watch.note([peer('a', 1)], T + 9000);
  assert.equal(isSending(), false);
  watch.note([peer('a', 2)], T + 10_000);
  assert.equal(isSending(), true);
});

test('pieces from before we looked say nothing of now', () => {
  const watch = new PeerWatch();
  const isSending = () => watch.peers[0].isSending;
  watch.note([peer('a', 9)], T);
  assert.equal(isSending(), false);
  watch.note([peer('a', 10)], T + 1500);
  assert.equal(isSending(), true);
  // The same video again, minutes later
  watch.note([peer('a', 30)], T + 300_000);
  assert.equal(isSending(), false);
  // One that comes in while we look, with its first piece
  watch.note([peer('b', 1)], T + 301_500);
  assert.equal(isSending(), true);
});

test('the download begins anew: its pieces count from the first one', () => {
  const watch = new PeerWatch();
  const isSending = () => watch.peers[0].isSending;
  watch.note([peer('a', 39)], T);
  watch.note([peer('a', 40)], T + 1500);
  watch.note([peer('a', 0)], T + 3000);
  assert.equal(isSending(), false);
  watch.note([peer('a', 1)], T + 4500);
  assert.equal(isSending(), true);
});

test('a Core that does not count the pieces: by the speed it tells', () => {
  const watch = new PeerWatch();
  watch.note(
    [peer('a', undefined), peer('b', undefined, { speed: 'IDLE' })],
    T
  );
  assert.deepEqual(
    watch.peers.map((p) => [p.id, p.isSending]),
    [
      ['a', true],
      ['b', false],
    ]
  );
  assert.equal(peersLine(watch.peers), '2 peers have it');
  const words = peerWords(watch.peers[0], 250);
  assert.equal(words.has, 'Has 100 of 250 missing pieces');
  assert.equal(words.state, 'Sending');
});

test('what it says', () => {
  const watch = new PeerWatch();
  const line = (...list) => (watch.note(list, T), peersLine(watch.peers));
  assert.equal(line(peer('a', 0)), '1 peer has it');
  assert.equal(line(peer('a', 0), peer('b', 0)), '2 peers have it');
  assert.equal(line(peer('a', 3), peer('b', 0)), 'From 1 peer');
  assert.equal(line(peer('a', 3), peer('b', 1)), 'From 2 peers');
  const [a] = watch.peers;
  assert.deepEqual(peerWords(a, 200), {
    name: 'Peer a',
    way: 'Has them itself',
    has: 'Has 100 of 200 missing pieces',
    state: 'Sending · sent 3 pieces',
    share: 0.5,
  });
  const relayed = {
    ...a,
    isDirect: false,
    speed: 'LOW',
    chunksReceived: 1,
    chunksAvailable: 0,
  };
  assert.deepEqual(peerWords(relayed, 200), {
    name: 'Peer a',
    way: 'Passes them on from others',
    has: 'Has 0 of 200 missing pieces',
    state: 'Sending, slowly · sent 1 piece',
    share: 0,
  });
  const quiet = { ...a, isSending: false, chunksReceived: 0 };
  assert.equal(peerWords(quiet, 200).state, 'Waiting');
});

test('how much of what is missing a peer has', () => {
  const [a] = [{ ...peer('a', 0), isSending: false }];
  const has = (chunksAvailable, missing) => {
    const w = peerWords({ ...a, chunksAvailable }, missing);
    return [w.has, w.share];
  };
  assert.deepEqual(has(200, 200), ['Has all 200 missing pieces', 1]);
  assert.deepEqual(has(1, 1), ['Has the missing piece', 1]);
  // The node has not said how many are missing, or needs none any more
  assert.deepEqual(has(1, null), ['Has 1 piece', null]);
  assert.deepEqual(has(40, null), ['Has 40 pieces', null]);
  assert.deepEqual(has(40, 0), ['Has 40 pieces', null]);
});

test('pieces that arrive between the two answers of the node', () => {
  const now = (missing, ...have) =>
    missingNow(
      have.map((n, i) => ({ ...peer(`${i}`, 0), chunksAvailable: n })),
      missing
    );
  assert.equal(now(1216, 1210, 1210, 300), 1210, 'six came in');
  assert.equal(
    now(1200, 1202, 40),
    1202,
    'the older answer is that of the peers'
  );
  assert.equal(now(1220, 1100, 900), 1220, 'nobody has all of it');
  assert.equal(now(40, 30), 40, 'a few of a small file are many');
  assert.equal(now(3, 3), 3);
  assert.equal(now(1, 0), 1, 'nobody has the last one');
  assert.equal(now(0, 5), null);
  assert.equal(now(null, 5), null);
  assert.equal(now(200), 200, 'no peers');
});

test('the pieces of a file that are missing', () => {
  const clock = new StartClock();
  assert.equal(clock.missing, null);
  const status = 'DOWNLOADING';
  clock.note({ status }, T);
  assert.equal(clock.missing, null);
  clock.note({ status, localChunkCount: 40, totalChunkCount: 300 }, T);
  assert.equal(clock.missing, 260);
  clock.note({ status, localChunkCount: 300, totalChunkCount: 300 }, T);
  assert.equal(clock.missing, 0);
});
