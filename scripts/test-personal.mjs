// The rows that are yours in Music, Podcasts, Movies and TV Series: what was watched last, titles
// like it (src/qt/lib/personal.ts), the songs picked and your artists (src/qt/lib/music/picks.ts),
// and more of your shows (src/qt/lib/podcasts/library.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-personal.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  pickSongs,
  songTaste,
  yourArtists,
} from '../src/qt/lib/music/picks.ts';
import {
  alike,
  daily,
  isFinished,
  isKnown,
  lastSeen,
  titlesLike,
} from '../src/qt/lib/personal.ts';
import { unheardOf } from '../src/qt/lib/podcasts/library.ts';
import { watchKey } from '../src/qt/lib/watched.ts';

const DAY = 86_400_000;
const NOW = 20_000 * DAY + 5000;

const seen = (id, position, watchedAt, duration = 6000) => ({
  name: 'Channel',
  metadataId: `${id}_metadata`,
  position,
  duration,
  watchedAt,
});
const ids = (list) => list.map((h) => h.metadataId.split('_')[0]).join(' ');

test('what was watched to its end, the last one first; the others go on', () => {
  const history = [
    seen('begun', 3000, 50),
    seen('first', 6000, 10),
    seen('credits', 5700, 30),
    seen('look', 5, 60),
  ];
  assert.equal(ids(lastSeen(history, {}, isFinished)), 'credits first');
  assert.equal(ids(lastSeen(history, {}, () => true)), 'begun credits first');
  assert.deepEqual(lastSeen(undefined, {}, isFinished), []);
});

test('a video of unknown length, or a very short one that was only opened, is not finished', () => {
  assert.equal(isFinished({ position: 500, duration: null }), false);
  assert.equal(isFinished({ position: 1, duration: 11 }), false);
});

test('one that was taken off the row comes back once it is watched again', () => {
  const key = watchKey('Channel', 'a_metadata');
  const off = { [key]: 100 };
  assert.equal(ids(lastSeen([seen('a', 6000, 90)], off, isFinished)), '');
  assert.equal(ids(lastSeen([seen('a', 6000, 110)], off, isFinished)), 'a');
});

test('a title counts once a quarter or ten minutes of it were seen', () => {
  assert.equal(isKnown({ position: 1500, duration: 6000 }), true);
  assert.equal(isKnown({ position: 700, duration: 60_000 }), true);
  assert.equal(isKnown({ position: 60, duration: 6000 }), false);
  assert.equal(isKnown({ position: 60, duration: null }), false);
  assert.equal(isKnown({ position: 8, duration: 20 }), false);
});

test('titles with at least half of the genres in common, those with all of them first', () => {
  assert.equal(alike([1, 2], [2, 1]), 1);
  assert.equal(alike([1], [1, 2]), 0.5);
  assert.equal(alike([1], [1, 2, 3]), 1 / 3);
  assert.equal(alike([], [1]), 0);
  const titles = [
    { id: 'none', g: [] },
    { id: 'far', g: [1, 3, 4] },
    { id: 'half', g: [1, 3] },
    { id: 'same', g: [2, 1] },
    { id: 'other', g: [9] },
  ];
  const like = titlesLike(
    [1, 2],
    titles,
    (x) => x.g,
    (x) => x.id,
    NOW
  );
  assert.equal(like.map((x) => x.id).join(' '), 'same half');
});

test('titles as much alike keep their order for a day, and have another the next', () => {
  const titles = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}` }));
  const at = (now) =>
    titlesLike(
      [1],
      titles,
      () => [1],
      (x) => x.id,
      now
    )
      .map((x) => x.id)
      .join();
  assert.equal(at(NOW), at(NOW + 3600_000));
  assert.notEqual(at(NOW), at(NOW + DAY));
  const n = daily('a text', NOW);
  assert.ok(n >= 0 && n < 1);
});

const song = (id, artist, genres = [], more = {}) => ({
  key: `AUDIO/Somebody/${id}`,
  service: 'AUDIO',
  name: 'Somebody',
  identifier: id,
  source: 'earbump',
  title: `Song ${id}`,
  artist,
  album: null,
  genres,
  cover: null,
  size: 1,
  created: 1,
  ...more,
});
const keys = (songs) => songs.map((s) => s.identifier).join(' ');

test('your artists: those of the songs played and liked, the one played most first', () => {
  const taste = songTaste(
    [song('1', 'Blue Band'), song('2', 'Red Band'), song('3', 'Red  band')],
    [song('4', 'Green Band')]
  );
  const artists = ['Green Band', 'Blue Band', 'Grey Band', 'Red Band'].map(
    (name) => ({ key: name.toLowerCase(), name })
  );
  assert.equal(
    yourArtists(artists, taste)
      .map((a) => a.name)
      .join(),
    'Red Band,Blue Band,Green Band'
  );
});

test('songs are picked of your artists and genres, not the ones you know', () => {
  const played = [song('1', 'Blue Band', ['rock'])];
  const liked = [song('2', 'Blue Band', ['rock'])];
  const all = [
    ...played,
    ...liked,
    // The same song, published by somebody else.
    song('again', 'Blue Band', ['rock'], { title: 'Song 1', name: 'Other' }),
    song('artist', 'Blue Band'),
    song('genre', 'Nobody Known', ['rock']),
    song('neither', 'Nobody Else', ['jazz']),
    song('unsaid', null),
  ];
  const picks = pickSongs(
    all,
    songTaste(played, liked),
    [...played, ...liked],
    NOW,
    24
  );
  assert.equal(keys(picks), 'artist genre');
});

test('"Other" is nothing that two songs have in common', () => {
  const played = [song('1', null, ['other'])];
  assert.deepEqual(
    pickSongs(
      [song('2', null, ['other'])],
      songTaste(played, []),
      played,
      NOW,
      24
    ),
    []
  );
});

test('no artist fills the picks, and there are no more than asked for', () => {
  const played = [song('p', 'Blue Band', ['rock'])];
  const taste = songTaste(played, []);
  const blue = Array.from({ length: 9 }, (_, i) => song(`b${i}`, 'Blue Band'));
  assert.equal(pickSongs(blue, taste, played, NOW, 24).length, 3);
  const many = Array.from({ length: 40 }, (_, i) =>
    song(`m${i}`, `Band ${i}`, ['rock'])
  );
  assert.equal(pickSongs(many, taste, played, NOW, 24).length, 24);
});

test('nothing played, nothing picked', () => {
  const taste = songTaste([], []);
  assert.deepEqual(
    pickSongs([song('1', 'A', ['rock'])], taste, [], NOW, 9),
    []
  );
  assert.deepEqual(yourArtists([{ key: 'a', name: 'A' }], taste), []);
});

const episode = (id, show) => ({
  show,
  row: { v: { name: 'Host', metadataId: `${id}_metadata` } },
});

test('more of your shows: the newest you did not hear, three of a show at most', () => {
  const all = [
    episode('a5', 'a'),
    episode('b1', 'b'),
    episode('a4', 'a'),
    episode('a3', 'a'),
    episode('c1', 'c'),
    episode('a2', 'a'),
    episode('a1', 'a'),
  ];
  const more = unheardOf(
    all,
    new Set(['a', 'c']),
    new Set(['host/a4_metadata']),
    16
  );
  assert.equal(ids(more.map((e) => e.row.v)), 'a5 a3 c1 a2');
  assert.deepEqual(unheardOf(all, new Set(), new Set(), 16), []);
});
