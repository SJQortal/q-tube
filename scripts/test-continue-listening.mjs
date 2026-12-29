// Home's Continue listening (src/qt/lib/continueListening.ts): which videos of the history are
// listened to, the one list of episodes and songs, and the places long songs keep
// (src/qt/lib/music/places.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-continue-listening.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isListened,
  listenedTo,
  playedAt,
} from '../src/qt/lib/continueListening.ts';
import {
  cleanPlaces,
  LONG_SONG,
  PLACES_MAX,
  withPlace,
} from '../src/qt/lib/music/places.ts';
import { SUBWIRE_EPISODES } from '../src/qt/lib/sources/subwire.ts';

const video = (more) => ({ metadataId: 'qtube_vid_a_metadata', ...more });

test('a podcast or an interview is listened to, whatever it is about', () => {
  assert.equal(isListened(video({ category: 12, genres: [12, 506] })), true);
  assert.equal(isListened(video({ category: 26, genres: [26, 507] })), true);
});

test('so is what was opened in Podcasts, and an episode of only sound', () => {
  assert.equal(isListened(video({ category: 4, podcast: true })), true);
  assert.equal(
    isListened({ metadataId: `${SUBWIRE_EPISODES}abc`, category: null }),
    true
  );
});

test('movies, series, music videos and other videos are watched', () => {
  for (const v of [
    { category: 1, genres: [120] },
    { category: 2, genres: [201] },
    { category: 3, genres: [302] },
    { category: 12, genres: [12] },
    { category: null },
    {},
  ])
    assert.equal(isListened(video(v)), false, JSON.stringify(v));
});

const episode = (id, watchedAt) => ({ id, watchedAt });
const song = (key, played) => ({ key, played });
const names = (list) =>
  list.map((x) => (x.kind === 'song' ? x.song.key : x.episode.id)).join(' ');

test('one list, the last heard first', () => {
  const list = listenedTo(
    [episode('E1', 50), episode('E2', 20)],
    [song('s1', 60), song('s2', 30), song('s3', 10)],
    {}
  );
  assert.equal(names(list), 's1 E1 s2 E2 s3');
});

test('songs kept before their time was noted come last, in their order', () => {
  const list = listenedTo(
    [episode('E1', 50)],
    [song('s1', 60), song('old1'), song('old2')],
    {}
  );
  assert.equal(names(list), 's1 E1 old1 old2');
  assert.equal(playedAt({ played: 'x' }), 0);
  assert.equal(playedAt({ played: NaN }), 0);
});

test('an evening of songs does not push the episodes out of the row, nor they the songs', () => {
  const songs = Array.from({ length: 40 }, (_, i) => song(`s${i}`, 1000 - i));
  const episodes = Array.from({ length: 40 }, (_, i) =>
    episode(`E${i}`, 40 - i)
  );
  const count = (list, kind) => list.filter((x) => x.kind === kind).length;
  const full = listenedTo(episodes, songs, {}, 16);
  assert.deepEqual([count(full, 'episode'), count(full, 'song')], [8, 8]);
  // What one leaves free the other has.
  const few = listenedTo(episodes.slice(0, 3), songs, {}, 16);
  assert.deepEqual([count(few, 'episode'), count(few, 'song')], [3, 13]);
  const quiet = listenedTo(episodes, songs.slice(0, 2), {}, 16);
  assert.deepEqual([count(quiet, 'episode'), count(quiet, 'song')], [14, 2]);
  assert.equal(listenedTo(episodes, songs, {}).length, 80);
  assert.equal(listenedTo([], [], {}, 16).length, 0);
});

test('a song taken off it comes back once it is played again', () => {
  const off = { s1: 100, old: 100 };
  assert.equal(names(listenedTo([], [song('s1', 90), song('old')], off)), '');
  assert.equal(names(listenedTo([], [song('s1', 101)], off)), 's1');
});

test('only a long song keeps its place', () => {
  assert.deepEqual(withPlace({}, 'a', 100, 240), {});
  assert.deepEqual(withPlace({}, 'a', 100.7, 3600), {
    a: { time: 100, duration: 3600 },
  });
  assert.deepEqual(withPlace({}, 'a', 100, NaN), {});
  assert.deepEqual(withPlace({}, 'a', 100, 0), {});
  assert.equal(Object.keys(withPlace({}, 'a', 100, LONG_SONG)).length, 1);
});

test('its first seconds do not take the place it had; its end does', () => {
  const had = withPlace({}, 'a', 1500, 3600);
  assert.equal(withPlace(had, 'a', 4, 3600), had);
  assert.deepEqual(withPlace(had, 'a', 30, 3600).a.time, 30);
  assert.deepEqual(withPlace(had, 'a', 3595, 3600), {});
  // Nothing was kept: nothing changes.
  const none = {};
  assert.equal(withPlace(none, 'a', 3595, 3600), none);
});

test('the oldest places go first', () => {
  let places = {};
  for (let i = 0; i < PLACES_MAX + 5; i++)
    places = withPlace(places, `s${i}`, 100, 3600);
  places = withPlace(places, 's5', 200, 3600);
  places = withPlace(places, 'new', 100, 3600);
  assert.equal(Object.keys(places).length, PLACES_MAX);
  assert.equal(places.s6, undefined);
  assert.equal(places.s5.time, 200);
});

test('what was kept is read back without what is no place', () => {
  assert.deepEqual(cleanPlaces(null), {});
  assert.deepEqual(cleanPlaces([1]), {});
  assert.deepEqual(
    cleanPlaces({
      a: { time: 20, duration: 900 },
      b: null,
      c: { time: 'x', duration: 9 },
      d: { time: 900, duration: 900 },
    }),
    { a: { time: 20, duration: 900 } }
  );
});
