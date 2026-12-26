// The game on the loading screen (src/qt/lib/blocks.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-blocks.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Blocks, COLS, goodPlace, playOn, ROWS } from '../src/qt/lib/blocks.ts';

const [LINE, SQUARE, T] = [0, 1, 2];

/** The same pieces each time. */
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
/** A game with this field (rows from the bottom up) and this piece. */
function game(kind, ...rows) {
  const g = new Blocks(seeded(1));
  const all = [...rows.reverse()];
  while (all.length < ROWS) all.unshift('.'.repeat(COLS));
  g.cells = all.join('').split('').map((c) => (c === '#' ? 1 : 0));
  g.piece = { kind, turns: 0, x: 3, y: kind === LINE ? -1 : 0 };
  return g;
}
const draw = (g) =>
  Array.from({ length: ROWS }, (_, y) =>
    g.cells.slice(y * COLS, (y + 1) * COLS).map((c) => (c ? '#' : '.')).join('')
  );
const columns = (g) => [...new Set(g.pieceCells.map((i) => i % COLS))].sort();

test('a piece falls row by row and stays at the bottom', () => {
  const g = game(SQUARE);
  for (let i = 0; i < ROWS - 2; i++) g.fall();
  assert.deepEqual(g.cells.filter(Boolean), [], 'it can still be moved');
  assert.ok(g.move(1));
  g.fall();
  assert.deepEqual(draw(g).slice(-3), ['........', '....##..', '....##..']);
  assert.equal(g.piece.y <= 0, true, 'the next one is at the top');
});

test('a piece stops at the sides and at other pieces', () => {
  const g = game(SQUARE, '######..');
  for (let i = 0; i < 20; i++) g.move(-1);
  assert.deepEqual(columns(g), [0, 1]);
  for (let i = 0; i < 20; i++) g.move(1);
  assert.deepEqual(columns(g), [6, 7]);
  for (let i = 0; i < ROWS - 2; i++) g.fall();
  assert.equal(g.move(-1), false, 'the row beside it is full');
});

test('a full row goes, and what is above comes down', () => {
  const g = game(SQUARE, '######..', '#.......');
  g.move(3);
  g.drop();
  assert.deepEqual(g.full, [ROWS - 1]);
  assert.equal(g.rows, 0, 'it shows for a moment');
  assert.equal(g.move(-1), false);
  g.fall();
  assert.equal(g.rows, 1);
  assert.deepEqual(g.full, []);
  assert.deepEqual(draw(g).slice(-2), ['........', '#.....##']);
});

test('four rows at a time', () => {
  const g = game(LINE, '#######.', '#######.', '#######.', '#######.');
  assert.ok(g.turn());
  for (let i = 0; i < 9; i++) g.move(1);
  g.drop();
  g.fall();
  assert.equal(g.rows, 4);
  assert.ok(g.cells.every((c) => !c));
});

test('every piece turns, also at the sides, and is itself after four turns', () => {
  for (let kind = 0; kind < 7; kind++) {
    for (const side of [-1, 1]) {
      const g = game(kind);
      g.fall();
      g.fall();
      const start = g.pieceCells.map((i) => i - g.piece.y * COLS - g.piece.x);
      for (let turn = 0; turn < 4; turn++) {
        assert.ok(g.turn(), `piece ${kind}`);
        assert.equal(g.pieceCells.length, 4);
        for (let i = 0; i < COLS; i++) g.move(side);
      }
      assert.deepEqual(g.pieceCells.map((i) => i - g.piece.y * COLS - g.piece.x), start);
    }
  }
});

test('it is over when there is no room for the next piece', () => {
  const g = new Blocks(seeded(3));
  for (let i = 0; i < 200 && !g.over; i++) g.drop();
  assert.ok(g.over);
  const before = [...g.cells];
  g.fall();
  g.drop();
  assert.equal(g.turn() || g.move(1), false);
  assert.deepEqual(g.cells, before);
});

test('it gets faster, up to a point', () => {
  const g = new Blocks(seeded(1));
  const at = (rows) => ((g.rows = rows), g.fallMs);
  assert.equal(at(0), at(4));
  assert.ok(at(5) < at(4));
  assert.ok(at(500) >= 100);
});

test('all seven pieces come before one comes again', () => {
  const g = new Blocks(seeded(7));
  const kinds = [];
  for (let i = 0; i < 14; i++) {
    kinds.push(g.piece.kind);
    g.cells = g.cells.map(() => 0);
    g.drop();
  }
  assert.equal(new Set(kinds.slice(0, 7)).size, 7);
  assert.equal(new Set(kinds.slice(7)).size, 7);
});

test('the game that plays itself fills rows and leaves no needless hole', () => {
  assert.equal(goodPlace(game(SQUARE, '######..').cells, { kind: SQUARE, turns: 0, x: 3, y: 0 }).x, 6);
  const t = game(T, '###.####');
  const to = goodPlace(t.cells, t.piece);
  assert.equal(to.turns, 2, 'its tip goes into the gap');

  const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((seed) => {
    const g = new Blocks(seeded(seed * 7919));
    for (let i = 0; i < 4000 && !g.over; i++) playOn(g);
    return g.rows;
  });
  rows.sort((a, b) => a - b);
  assert.ok(rows[4] >= 20, `rows: ${rows}`);
});
