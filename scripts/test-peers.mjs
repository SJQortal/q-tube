// The peers on the loading screen (src/qt/lib/peers.ts).
// Run: node --experimental-strip-types --test scripts/test-peers.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hexArt,
  peersLine,
  peerWords,
  PeerWatch,
  SEATS,
  triangleCount,
} from '../src/qt/lib/peers.ts';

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
  assert.equal(peerWords(watch.peers[0]).counts, 'Has 100 pieces');
});

test('each keeps its seat, and a new one takes a free one', () => {
  const watch = new PeerWatch();
  const names = [...'abcdefghij'];
  watch.note(
    names.map((id, i) => peer(id, 20 - i)),
    T
  );
  const before = [...watch.seats];
  assert.equal(new Set(before).size, SEATS);
  assert.ok(!before.includes('i') && !before.includes('j'));
  // The last one is the best by now, "h" lost its place, "c" is gone
  watch.note(
    names
      .filter((id) => id !== 'c')
      .map((id, i) => peer(id, id === 'j' ? 99 : 20 - i)),
    T + 1500
  );
  for (const [seat, id] of before.entries()) {
    if (watch.peers.slice(0, SEATS).some((p) => p.id === id))
      assert.equal(watch.seats[seat], id);
  }
  assert.ok(watch.seats.includes('j'));
  assert.ok(!watch.seats.includes('c'));
  watch.note([], T + 3000);
  assert.deepEqual(watch.seats, Array(SEATS).fill(null));
});

test('what it says', () => {
  const watch = new PeerWatch();
  const line = (...list) => (watch.note(list, T), peersLine(watch.peers));
  assert.equal(line(peer('a', 0)), '1 peer has it');
  assert.equal(line(peer('a', 0), peer('b', 0)), '2 peers have it');
  assert.equal(line(peer('a', 3), peer('b', 0)), 'From 1 peer');
  assert.equal(line(peer('a', 3), peer('b', 1)), 'From 2 peers');
  const [a] = watch.peers;
  assert.deepEqual(peerWords(a), {
    name: 'Peer a',
    state: 'Sending',
    way: 'Has it itself',
    counts: 'Sent 3 pieces, has 100 more',
  });
  const relayed = {
    ...a,
    isDirect: false,
    speed: 'LOW',
    chunksReceived: 1,
    chunksAvailable: 0,
  };
  assert.deepEqual(peerWords(relayed), {
    name: 'Peer a',
    state: 'Sending, slowly',
    way: 'Passes it on from others',
    counts: 'Sent 1 piece',
  });
});

test('the picture: the same for an id, another for another, never empty', () => {
  // A hexagon of 24 triangles, drawn as twelve with their mirror images
  assert.equal(triangleCount, 12);
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const art = hexArt(`peer${i}`);
    assert.deepEqual(art, hexArt(`peer${i}`));
    assert.ok(art.strong && art.light);
    assert.ok(art.hue >= 0 && art.hue < 360);
    seen.add(JSON.stringify(art));
  }
  assert.ok(seen.size >= 498, `${seen.size} of 500 are different`);
});
