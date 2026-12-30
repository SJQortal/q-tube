// The queue of the music player (src/qt/lib/music/queue.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-music-queue.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  atItem,
  comingUp,
  emptyQueue,
  fromKept,
  queueOf,
  songNow,
  stepBack,
  stepOn,
  toKeep,
  withLast,
  withMoved,
  withNext,
  without,
  withoutNext,
  withRound,
  withShuffle,
} from '../src/qt/lib/music/queue.ts';

const song = (t, more = {}) => ({
  service: 'AUDIO',
  name: 'P',
  identifier: t,
  key: `AUDIO/P/${t}`,
  source: 'earbump',
  title: t,
  artist: null,
  album: null,
  genres: [],
  cover: null,
  size: 1,
  created: 1,
  ...more,
});
const songs = (text) => [...text].map((t) => song(t));
const names = (q) => q.items.map((x) => x.song.title).join('');
const now = (q) => songNow(q)?.title;
const mode = (shuffle = false, repeat = 'off') => ({ shuffle, repeat });
/** Numbers that look random and are the same in every run. */
const dice =
  (n = 7) =>
  () =>
    (n = (n * 16807) % 2147483647) / 2147483647;
const sorted = (text) => [...text].sort().join('');

test('a list in its order, from the chosen song', () => {
  const q = queueOf(songs('abcde'), 2, mode());
  assert.equal(names(q), 'abcde');
  assert.equal(now(q), 'c');
  assert.equal(now(stepOn(q, true)), 'd');
  assert.equal(now(stepBack(q)), 'b');
  assert.equal(now(queueOf(songs('abc'), 9, mode())), 'c');
  assert.deepEqual(queueOf([], 0, mode()), emptyQueue());
  assert.equal(stepOn(emptyQueue(), false), null);
  assert.equal(songNow(emptyQueue()), null);
});

test('the ends of the list, with each kind of repeat', () => {
  const last = (repeat) => queueOf(songs('abc'), 2, mode(false, repeat));
  assert.equal(stepOn(last('off'), true), null);
  assert.equal(stepOn(last('off'), false), null);
  assert.equal(now(stepOn(last('all'), true)), 'a');
  assert.equal(now(stepOn(last('one'), true)), 'c');
  // Next goes on all the same.
  assert.equal(now(stepOn(last('one'), false)), 'a');
  const first = (repeat) => queueOf(songs('abc'), 0, mode(false, repeat));
  assert.equal(stepBack(first('off')), null);
  assert.equal(now(stepBack(first('all'))), 'c');
});

test('shuffle: the chosen song first, every song once, and back in order when it is turned off', () => {
  const q = queueOf(songs('abcdefgh'), 3, mode(true), dice());
  assert.equal(now(q), 'd');
  assert.equal(q.at, 0);
  assert.notEqual(names(q), 'dabcefgh');
  assert.equal(sorted(names(q)), 'abcdefgh');
  const later = stepOn(stepOn(q, true), true);
  const off = withShuffle(later, false);
  assert.equal(names(off), 'abcdefgh');
  assert.equal(now(off), now(later));
  const on = withShuffle(off, true, dice(3));
  assert.equal(now(on), now(off));
  assert.equal(on.at, 0);
  assert.equal(sorted(names(on)), 'abcdefgh');
});

test('shuffle begins with a song the node has', () => {
  const list = songs('abcdefgh');
  list[5] = song('f', { onNode: true });
  for (let i = 1; i < 20; i++) {
    assert.equal(now(queueOf(list, null, mode(true), dice(i))), 'f');
    assert.equal(names(queueOf(list, 0, mode(true), dice(i)))[1], 'f');
  }
});

test('shuffle with Repeat all goes round again without the same song twice in a row', () => {
  for (let i = 1; i < 30; i++) {
    let q = queueOf(songs('abcd'), null, mode(true, 'all'), dice(i));
    for (let n = 0; n < 12; n++) {
      const was = now(q);
      q = stepOn(q, true, dice(i * 100 + n));
      assert.notEqual(now(q), was);
      assert.equal(sorted(names(q)), 'abcd');
    }
  }
});

test('Play next', () => {
  let q = queueOf(songs('abcd'), 1, mode());
  q = withNext(withNext(q, songs('yz')), songs('n'));
  assert.equal(names(q), 'abnyzcd');
  assert.equal(now(q), 'b');
  // Shuffle keeps them next.
  const on = withShuffle(q, true, dice());
  assert.equal(names(on).slice(0, 4), 'bnyz');
  assert.equal(names(withShuffle(on, false)), 'abnyzcd');
  // Shuffle turned on and off while an added one plays: what played before it stays before it.
  const added = withNext(queueOf(songs('abcd'), 0, mode()), songs('x'));
  const back = withShuffle(
    withShuffle(stepOn(added, true), true, dice()),
    false
  );
  assert.equal(names(back), 'axbcd');
  assert.equal(now(back), 'x');
  // With nothing in the player.
  assert.equal(now(withNext(emptyQueue(), songs('ab'))), 'a');
});

test('Add to queue: last of all', () => {
  let q = queueOf(songs('abcd'), 1, mode());
  q = withLast(q, songs('x'));
  assert.equal(names(q), 'abcdx');
  q = withLast(q, songs('yz'));
  assert.equal(names(q), 'abcdxyz');
  assert.equal(now(q), 'b');
  // Play next still goes before them.
  assert.equal(names(withNext(q, songs('n'))), 'abncdxyz');
  // Also while the list is shuffled, and once shuffle is turned off.
  const on = withLast(withShuffle(queueOf(songs('abcd'), 0, mode()), true, dice()), songs('xy'));
  assert.equal(names(on).slice(-2), 'xy');
  assert.equal(names(withShuffle(on, false)), 'abcdxy');
  // After a song that Play next put last.
  assert.equal(names(withLast(withNext(queueOf(songs('a'), 0, mode()), songs('n')), songs('x'))), 'anx');
  // The last one plays: it is the next, not one of the round before.
  let end = queueOf(songs('ab'), 1, mode(false, 'all'));
  end = withLast(end, songs('x'));
  assert.equal(now(stepOn(end, true)), 'x');
  // With nothing in the player.
  assert.equal(now(withLast(emptyQueue(), songs('ab'))), 'a');
  assert.equal(withLast(q, []), q);
});

test('the same song twice in the queue', () => {
  const [a, b] = songs('ab');
  const q = queueOf([a, b, a], 0, mode());
  assert.equal(new Set(q.items.map((x) => x.id)).size, 3);
  assert.equal(atItem(q, q.items[2].id).at, 2);
  assert.equal(names(without(q, (x) => x.id === q.items[0].id)), 'ba');
});

test('moving songs keeps the one that plays', () => {
  const q = queueOf(songs('abcde'), 1, mode());
  const id = (t) => q.items.find((x) => x.song.title === t).id;
  let m = withMoved(q, id('e'), 2);
  assert.equal(names(m), 'abecd');
  assert.equal(now(m), 'b');
  m = withMoved(m, id('a'), 4);
  assert.equal(names(m), 'becda');
  assert.equal(now(m), 'b');
  assert.equal(names(withMoved(m, id('b'), 99)), 'ecdab');
  assert.equal(now(withMoved(m, id('b'), 99)), 'b');
  assert.equal(withMoved(q, -1, 2), q);
  // Moved in among those of Play next, it is one of them: shuffle keeps them all next.
  let x = withNext(queueOf(songs('abcd'), 0, mode()), songs('xy'));
  x = withMoved(x, x.items[5].id, 2);
  assert.equal(names(x), 'axdybc');
  assert.equal(names(withShuffle(x, true, dice())).slice(0, 4), 'axdy');
});

test('songs that go: those of a hidden publisher', () => {
  const q = queueOf(songs('abcde'), 2, mode());
  const drop = (text) => without(q, (x) => text.includes(x.song.title));
  assert.equal(now(drop('ab')), 'c');
  assert.equal(now(drop('c')), 'd');
  assert.equal(now(drop('cde')), 'b');
  assert.equal(drop('x'), q);
  assert.deepEqual(drop('abcde'), emptyQueue(q));
  assert.equal(names(withoutNext(q)), 'abc');
});

test('the songs to ask the node for early', () => {
  const at = (i, m) => queueOf(songs('abc'), i, m);
  const list = (q) =>
    comingUp(q, 2)
      .map((s) => s.title)
      .join('');
  assert.equal(list(at(0, mode())), 'bc');
  assert.equal(list(at(2, mode())), '');
  assert.equal(list(at(1, mode(false, 'all'))), 'ca');
  assert.equal(list(at(2, mode(false, 'all'))), 'ab');
  assert.equal(list(at(0, mode(false, 'one'))), '');
});

test('shuffle with Repeat all: the next round is known when the last song plays', () => {
  for (let i = 1; i < 30; i++) {
    let q = queueOf(songs('abcd'), null, mode(true, 'all'), dice(i));
    assert.equal(withRound(q), q);
    q = { ...q, at: 3 };
    assert.deepEqual(comingUp(q, 2), []);
    q = withRound(q, dice(i));
    assert.equal(withRound(q, dice(i + 1)), q);
    const [next] = comingUp(q, 2);
    assert.notEqual(next.title, now(q));
    // It is what plays, and the list is whole.
    const on = stepOn(q, true, dice(i + 2));
    assert.equal(now(on), next.title);
    assert.equal(sorted(names(on)), 'abcd');
    assert.equal(on.round, undefined);
    assert.deepEqual(comingUp({ ...q, repeat: 'off' }, 2), []);
    // Songs added or taken away meanwhile: another round.
    const less = without(q, (x) => x.song.title === next.title);
    assert.ok(!names(stepOn(less, true, dice(i))).includes(next.title));
    assert.equal('round' in toKeep(q), false);
  }
});

test('kept on the device and read again', () => {
  let q = withNext(queueOf(songs('abcde'), 2, mode(false, 'all')), songs('x'));
  const back = fromKept(structuredClone(toKeep(q)));
  assert.equal(names(back), 'abcxde');
  assert.equal(now(back), 'c');
  assert.equal(back.repeat, 'all');
  assert.equal(names(withLast(back, songs('y'))), 'abcxdey');
  // Of a long queue only what is around the song.
  q = queueOf(
    Array.from({ length: 4000 }, (_, i) => song(`s${i}`)),
    2000,
    mode()
  );
  assert.equal(q.items.length, 4000);
  const kept = toKeep(q);
  assert.equal(kept.items.length, 451);
  assert.equal(now(fromKept(kept)), 's2000');
  // A list longer than the queue still has the chosen song.
  const long = Array.from({ length: 9000 }, (_, i) => song(`s${i}`));
  for (const i of [0, 30, 4999, 5000, 8999])
    assert.equal(now(queueOf(long, i, mode())), `s${i}`);
  assert.equal(queueOf(long, 8999, mode()).items.length, 5000);
});

test('what was kept may be damaged', () => {
  for (const x of [
    null,
    1,
    'a',
    {},
    { items: 3 },
    { items: [] },
    { items: [null, { song: { title: 'a' } }] },
  ])
    assert.equal(fromKept(x), null);
  const items = [{ song: 1 }, ...songs('ab').map((s) => ({ song: s }))];
  const q = fromKept({ items, at: 2, repeat: 'no', shuffle: 1 });
  assert.equal(names(q), 'ab');
  assert.equal(now(q), 'b');
  assert.equal(q.repeat, 'off');
  assert.equal(q.shuffle, false);
  assert.equal(fromKept({ items, at: NaN }).at, 0);
  assert.equal(fromKept({ items, at: 99 }).at, 1);
});
