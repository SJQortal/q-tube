// When Lite's loading screen has the game (src/qt/lib/waitGame.ts): by the node until it is chosen.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-wait-game.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gameChoice, hasWaitGame } from '../src/qt/lib/waitGame.ts';

test('nobody chose: only where the node fetches a whole video first', () => {
  assert.equal(hasWaitGame(null, true), true);
  assert.equal(hasWaitGame(null, false), false);
});

test('a choice counts on every node', () => {
  for (const loadsWhole of [true, false]) {
    assert.equal(hasWaitGame(true, loadsWhole), true);
    assert.equal(hasWaitGame(false, loadsWhole), false);
  }
});

test('settings from before: on was chosen, off was only the default', () => {
  assert.equal(gameChoice({ v: 2, waitGame: true }), true);
  assert.equal(gameChoice({ v: 2, waitGame: false }), null);
  assert.equal(gameChoice({ waitGame: false }), null);
});

test('settings of now keep what was chosen', () => {
  assert.equal(gameChoice({ v: 3, waitGame: true }), true);
  assert.equal(gameChoice({ v: 3, waitGame: false }), false);
  assert.equal(gameChoice({ v: 3, waitGame: null }), null);
  assert.equal(gameChoice({ v: 3 }), null);
  assert.equal(gameChoice({}), null);
  assert.equal(gameChoice({ v: 3, waitGame: 'yes' }), null);
});
