// The channels a search names, in the suggestions under the search field (src/qt/lib/searchWords.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-search-names.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelsNamed, namesCovered, tokens } from '../src/qt/lib/searchWords.ts';

const channel = (name, o = {}) => ({ name, subscribed: false, known: false, latest: 0, ...o });
const LIST = [
  channel('Garden Talks', { latest: 50 }),
  channel('Old Garden', { latest: 90 }),
  channel('garden', { latest: 1 }),
  channel('Gardeners', { latest: 70 }),
  channel('Kindergarden', { latest: 99 }),
  channel('Café Müller', { latest: 5 }),
  channel('The Quiet Hour', { latest: 5 }),
  channel('News of the Day', { latest: 5 }),
];
const named = (text, list = LIST) => channelsNamed(list, tokens(text)).map((c) => c.name);

test('the name itself first, then names that begin so, a later word, the middle of a word', () => {
  assert.deepEqual(named('garden'), ['garden', 'Gardeners', 'Garden Talks', 'Old Garden', 'Kindergarden']);
});

test('two letters find the beginnings of words only', () => {
  assert.deepEqual(named('ga'), ['Gardeners', 'Garden Talks', 'garden', 'Old Garden']);
  assert.deepEqual(named('de'), []);
});

test('subscribed channels first, then the ones known, but never before the name itself', () => {
  const list = [channel('garden'), channel('Gardeners', { latest: 70 }), channel('Gardena', { known: true }), channel('Old Garden', { subscribed: true })];
  assert.deepEqual(named('garden', list), ['garden', 'Old Garden', 'Gardena', 'Gardeners']);
});

test('words in any order, every one of them; accents, signs and capitals do not matter', () => {
  assert.deepEqual(named('talks garden'), ['Garden Talks']);
  assert.deepEqual(named('garden shoes'), []);
  assert.deepEqual(named('CAFE mull'), ['Café Müller']);
  assert.deepEqual(named('cafemuller'), ['Café Müller']);
});

test('small words left out of the search still make the name', () => {
  const list = [channel('Quiet Hour Live', { latest: 9 }), channel('The Quiet Hour')];
  assert.deepEqual(channelsNamed(list, ['quiet', 'hour'], 'thequiethour').map((c) => c.name), ['The Quiet Hour', 'Quiet Hour Live']);
});

test('nothing typed names nothing', () => assert.deepEqual(named(''), []));

test('typing on needs no other lookup when all names were found', () => {
  assert.ok(namesCovered([['ga', false]], 'gard'));
  assert.ok(namesCovered([['ga', true]], 'ga'));
  assert.ok(!namesCovered([['ga', true]], 'gard'), 'more names have it than were found');
  assert.ok(!namesCovered([['gard', false]], 'ga'));
  assert.ok(!namesCovered([], 'ga'));
});
