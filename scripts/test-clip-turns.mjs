// Which hover clip plays (src/qt/lib/clipTurns.ts): only one at a time, and on a touch screen the
// one of the card in the middle, once, after the page has lain still for about a second.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-clip-turns.mjs
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { mostCentral, REST_MS, selfPlaying, takeTurn } from '../src/qt/lib/clipTurns.ts';

const at = (left, top, width = 340, height = 190) => ({ left, top, width, height });
const VIEW = at(0, 60, 375, 650); // its middle: 187.5, 385

test('the card nearest to the middle of the page', () => {
  const list = { a: at(17, 70), b: at(17, 285), c: at(17, 500) };
  const pick = (names) => mostCentral(names, (n) => list[n], VIEW);
  assert.equal(pick(['a', 'b', 'c']), 'b');
  assert.equal(pick(['a', 'c']), 'c', 'the middle one has no clip: the next nearest');
  assert.equal(pick(['a']), 'a');
  assert.equal(pick([]), null);
});

test('in a sideways row it is the one in the middle of the row', () => {
  const row = [0, 1, 2, 3].map((n) => at(-60 + n * 150, 300, 136, 204));
  assert.equal(mostCentral(row, (b) => b, VIEW), row[1]);
});

test('of two just as near it is the first one', () => {
  const two = [at(0, 300, 180), at(195, 300, 180)];
  assert.equal(mostCentral(two, (b) => b, VIEW), two[0]);
  assert.equal(mostCentral([...two].reverse(), (b) => b, VIEW), two[1]);
});

test('one clip in the whole app: a new one stops the one before', () => {
  const log = [];
  const overA = takeTurn(() => log.push('a stops'));
  const overB = takeTurn(() => log.push('b stops'));
  assert.deepEqual(log, ['a stops']);
  overA(); // late: it must not take b's place away
  takeTurn(() => log.push('c stops'))();
  assert.deepEqual(log, ['a stops', 'b stops']);
  overB();
  takeTurn(() => log.push('d stops'))();
  assert.deepEqual(log, ['a stops', 'b stops'], 'one that is over is not stopped again');
});

/** A phone with cards that have a clip, 250 px apart. `log`: what started and stopped. */
function phone(names) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const s = { log: [], free: true, top: 0, boxes: 0, take: {} };
  const boxOf = (n) => (s.boxes++, at(17, 70 + names.indexOf(n) * 250 - s.top));
  s.turns = selfPlaying({ boxOf, view: () => VIEW, free: () => s.free });
  s.wait = (ms) => mock.timers.tick(ms);
  s.look = () => {
    for (const n of names) {
      const b = boxOf(n);
      const inside = Math.min(b.top + b.height, 710) - Math.max(b.top, 60);
      s.turns.seen(n, inside >= 0.6 * b.height, inside <= 0);
    }
  };
  s.scroll = (by) => {
    s.top += by;
    s.turns.scrolled();
    s.look();
  };
  for (const n of names) s.take[n] = s.turns.add(n, (on) => s.log.push(on ? n : `${n} stops`));
  s.look();
  s.said = () => s.log.splice(0);
  return s;
}

test('it plays after the page lay still for a second, one card, once', () => {
  const s = phone(['a', 'b', 'c', 'd']);
  s.wait(REST_MS - 1);
  assert.deepEqual(s.said(), []);
  s.wait(1);
  assert.deepEqual(s.said(), ['b']);
  s.wait(60_000);
  assert.deepEqual(s.said(), [], 'nothing else starts while it plays');
  s.turns.over('b', true);
  assert.deepEqual(s.said(), ['b stops']);
  s.wait(60_000);
  s.turns.touched(true);
  s.turns.touched(false);
  s.scroll(3);
  s.wait(60_000);
  assert.deepEqual(s.said(), [], 'the clips do not go round, and it does not play again');
});

test('a scroll stops it, and the next one waits for the end of the scroll', () => {
  const s = phone(['a', 'b', 'c', 'd']);
  s.wait(REST_MS);
  s.scroll(4);
  assert.deepEqual(s.said(), ['b'], 'a few pixels are no scroll');
  s.scroll(40);
  assert.deepEqual(s.said(), ['b stops']);
  for (let i = 0; i < 20; i++) {
    s.wait(REST_MS - 100);
    s.scroll(10);
  }
  assert.deepEqual(s.said(), []);
  s.wait(REST_MS);
  assert.deepEqual(s.said(), ['c']);
});

test('a row that scrolls elsewhere does not stop it', () => {
  const s = phone(['a', 'b']);
  s.wait(REST_MS);
  s.turns.scrolled();
  assert.deepEqual(s.said(), ['b']);
});

test('one that was stopped, or was away from the screen, plays again', () => {
  const s = phone(['a', 'b', 'c', 'd', 'e', 'f']);
  s.wait(REST_MS);
  s.scroll(20);
  s.wait(REST_MS);
  assert.deepEqual(s.said(), ['b', 'b stops', 'b']);
  s.turns.over('b', true);
  s.scroll(750);
  s.scroll(-750);
  s.wait(REST_MS);
  assert.deepEqual(s.said(), ['b stops', 'b']);
});

test('not while a finger is on the screen', () => {
  const s = phone(['a', 'b']);
  s.wait(REST_MS / 2);
  s.turns.touched(true);
  s.scroll(0);
  s.look();
  s.wait(10 * REST_MS);
  assert.deepEqual(s.said(), []);
  s.turns.touched(false);
  s.wait(REST_MS - 1);
  assert.deepEqual(s.said(), []);
  s.wait(1);
  assert.deepEqual(s.said(), ['b']);
});

test('not while something is in the way; it looks again after the next touch', () => {
  const s = phone(['a', 'b']);
  s.free = false;
  s.wait(10 * REST_MS);
  s.free = true;
  s.wait(10 * REST_MS);
  assert.deepEqual(s.said(), []);
  s.turns.touched(true);
  s.turns.touched(false);
  s.wait(REST_MS);
  assert.deepEqual(s.said(), ['b']);
});

test('it stops with its card, with the page out of sight, and as the card leaves the screen', () => {
  const s = phone(['a', 'b', 'c']);
  s.wait(REST_MS);
  s.turns.stop();
  s.turns.rest();
  s.wait(REST_MS);
  s.turns.seen('b', false, false);
  s.wait(REST_MS);
  assert.deepEqual(s.said(), ['b', 'b stops', 'b', 'b stops']);
  s.turns.seen('b', true, false);
  s.wait(REST_MS);
  s.take.b();
  assert.deepEqual(s.said(), ['b', 'b stops']);
  s.turns.rest();
  s.wait(REST_MS);
  assert.deepEqual(s.said().length, 1, 'the others go on');
});

test('a card that comes later joins without putting off the others', () => {
  const s = phone(['a']);
  s.wait(REST_MS - 100);
  s.turns.add('z', () => s.log.push('z'));
  s.turns.seen('z', false, true);
  s.wait(100);
  assert.deepEqual(s.said(), ['a']);
});

test('without a clip on the page a scroll measures nothing and sets no timer', () => {
  const s = phone([]);
  for (let i = 0; i < 100; i++) s.turns.scrolled();
  s.turns.touched(false);
  s.wait(REST_MS);
  assert.equal(s.boxes, 0);
  assert.deepEqual(s.said(), []);
});
