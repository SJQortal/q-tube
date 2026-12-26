// Music videos: what kind of music they are, their titles, their queue and their addresses
// (src/qt/lib/music/video*.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-music-videos.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  musicPageOf,
  musicVideoPath,
  musicVideosPath,
} from '../src/qt/lib/music/paths.ts';
import {
  genresOfArtists,
  isOfKind,
  kindCounts,
  kindsOfVideos,
  kindsSaid,
  readKinds,
} from '../src/qt/lib/music/videoKinds.ts';
import {
  listVideos,
  mixVideos,
  useVideoList,
} from '../src/qt/lib/music/videoList.ts';
import {
  afterThis,
  likeThis,
  mixed,
  searchVideos,
  videoKeyOf,
} from '../src/qt/lib/music/videoQueue.ts';
import {
  artistOfTitle,
  splitVideoTitle,
} from '../src/qt/lib/music/videoTitle.ts';

const video = (title, name = 'Publisher', about = '') => ({
  v: { name, title, metadataId: `${title.replace(/\W+/g, '-')}_metadata` },
  about,
});
const keyOf = (x) => videoKeyOf(x.v);
const kinds = (videos, artists = new Map()) => kindsOfVideos(videos, artists);

// ------------------------------------------------------------ titles

const titles = [
  ['Artist - Song', 'Artist', 'Song'],
  ['Artist - Song (Official Video)', 'Artist', 'Song'],
  ['Artist – Song [Official Music Video] [4K]', 'Artist', 'Song'],
  ['Artist - Song (Official Music Vi', 'Artist', 'Song'],
  ['Artist - Song | Official Audio', 'Artist', 'Song'],
  ['Artist - Song - Music Video', 'Artist', 'Song'],
  ['Artist - Song Lyric Music Video', 'Artist', 'Song'],
  ['Artist - Song (Live at the Hall)', 'Artist', 'Song (Live at the Hall)'],
  ['Artist: Song', 'Artist', 'Song'],
  ['Artist "Song"', 'Artist', '"Song"'],
  ['07. Artist - Song', 'Artist', 'Song'],
  ['01 Artist - Song', 'Artist', 'Song'],
  ['22 Crew - Song', '22 Crew', 'Song'],
  ['Artist - Song - Part', 'Artist', 'Song - Part'],
  ['A-ha - Song', 'A-ha', 'Song'],
  ['Song | Artist', null, 'Song | Artist'],
  ['Techno Mix 2026 - Peak Time', null, 'Techno Mix 2026 - Peak Time'],
  ['Official Audio Song', null, 'Song'],
  ['Original Audio Song', null, 'Song'],
  ['Official Video', null, 'Official Video'],
  ['Lyrics', null, 'Lyrics'],
  ['A Good Video', null, 'A Good Video'],
  ['Song with music', null, 'Song with music'],
  ['\u{1d413}\u{1d404}\u{1d402}\u{1d407} set', null, 'TECH set'],
];
for (const [text, artist, title] of titles)
  test(`title: ${text}`, () =>
    assert.deepEqual(splitVideoTitle(text), { artist, title }));

test('title: the name of the channel after the song is left out', () => {
  assert.deepEqual(
    splitVideoTitle('Official Audio Some Song Publisher', 'Publisher'),
    { artist: null, title: 'Some Song' }
  );
  // Only as a word of its own, and not where it belongs to the sentence.
  assert.equal(
    splitVideoTitle('Some Song by Publisher', 'Publisher').title,
    'Some Song by Publisher'
  );
  assert.equal(splitVideoTitle('Publisher', 'Publisher').title, 'Publisher');
});

test('title: "Song - Artist" on the channel of the artist', () => {
  assert.deepEqual(splitVideoTitle('Song - Publisher', 'Publisher'), {
    artist: 'Publisher',
    title: 'Song',
  });
  assert.equal(artistOfTitle('Song - Publisher', 'Publisher'), 'publisher');
  assert.equal(artistOfTitle('Song'), null);
});

test('title: long and strange ones take no time', () => {
  const started = performance.now();
  for (const t of [
    '('.repeat(5000),
    ' - '.repeat(3000),
    'official '.repeat(2000),
    `${'music '.repeat(2000)}x`,
    '\u0000\u202e[[[]]]',
    '',
  ])
    splitVideoTitle(t, 'Publisher');
  assert.ok(performance.now() - started < 200);
});

// ------------------------------------------------------------ kinds

test('kind: what the video says of itself', () => {
  assert.deepEqual(kindsSaid('Peak Time Techno Mix', ''), ['techno']);
  const [a, b, c] = kinds([
    video('One | Melodic Techno'),
    video('Two', 'Publisher2', 'Words about it #metal'),
    video('Three', 'Publisher3', 'A day at the sea'),
  ]);
  assert.ok(a.includes('techno'));
  assert.deepEqual(b, ['metal']);
  assert.deepEqual(c, []);
});

test('kind: the songs of the artist tell it', () => {
  const artists = genresOfArtists([
    { artist: 'Some Artist', genres: ['blues'] },
    { artist: 'Some Artist', genres: ['blues', 'rock'] },
    { artist: 'Some Artist', genres: ['blues'] },
  ]);
  const [a] = kinds([video('Some Artist - Song')], artists);
  assert.equal(a[0], 'blues');
});

test('kind: what its owner picked comes before anything it says', () => {
  const picked = (title, genres, name) => {
    const one = video(title, name);
    return { ...one, v: { ...one.v, category: 3, genres } };
  };
  assert.deepEqual(
    kinds([
      picked('Techno Mix', [302, 315]),
      picked('Techno Mix', [3]),
      picked('Techno Mix', [399]),
      picked('A Song', [316, 26]),
      // Moved to another category since by an older app: the list no longer counts.
      {
        ...picked('Techno Mix', [302]),
        v: { ...video('Techno Mix').v, category: 12, genres: [302] },
      },
    ]),
    [['rock', 'blues'], ['techno'], [], ['classical'], ['techno']]
  );
  // "Other" is no guess from the channel's other videos, and they learn from what is picked.
  const channel = [302, 302, 302, 302].map((g, i) =>
    picked(`Song ${i}`, [g], 'Somebody')
  );
  const all = kinds([
    ...channel,
    picked('Song 5', [399], 'Somebody'),
    video('Song 6', 'Somebody'),
  ]);
  assert.deepEqual(all.slice(4), [[], ['rock']]);
});

test('kind: read in slices is the same as read at once', () => {
  const videos = Array.from({ length: 3000 }, (_, i) =>
    video(`Song ${i} ${['Techno', 'Blues guitar', 'Nothing'][i % 3]}`, `P${i}`)
  );
  let slices = 0;
  while (!readKinds(videos, 1) && slices < 5000) slices++;
  assert.ok(slices > 1 && slices < 5000);
  const again = videos.map(({ v, about }) => ({ v: { ...v }, about }));
  assert.deepEqual(kinds(videos), kinds(again));
});

test('kind: each is counted, and the rest are "other"', () => {
  const videos = [
    video('Techno Mix', 'P1'),
    video('Techno Set', 'P2'),
    video('A day at the sea', 'P3'),
  ];
  const all = kinds(videos);
  const counts = new Map(kindCounts(all).map((x) => [x.genre, x.videos]));
  assert.equal(counts.get('techno'), 2);
  assert.equal(counts.get('other'), 1);
  assert.deepEqual(
    all.map((k) => isOfKind(k, 'other')),
    [false, false, true]
  );
});

// ------------------------------------------------------------ search and queue

test('search: all of the words, in the title, channel, kind or description', () => {
  const videos = [
    video('Night Drive', 'Alpha', 'Recorded in the harbour'),
    video('Harbour', 'Beta'),
    video('Morning', 'Night Channel'),
  ];
  const kind = new Map([[keyOf(videos[2]), ['jazz']]]);
  const found = (words) =>
    searchVideos(videos, kind, words).map((x) => x.v.title);
  assert.deepEqual(found('harbour'), ['Harbour', 'Night Drive']);
  assert.deepEqual(found('night alpha'), ['Night Drive']);
  assert.deepEqual(found('JAZZ'), ['Morning']);
  assert.deepEqual(found('nothing like it'), []);
  assert.equal(searchVideos(videos, null, 'morning').length, 1);
});

test('queue: like this one: the artist, then the kind, then the channel', () => {
  const here = video('Artist - One', 'Label');
  const all = [
    video('Someone - Far', 'Elsewhere'),
    video('Other - Two', 'Label'),
    video('Third - Three', 'Third Channel'),
    video('Artist - Four', 'Fan'),
    here,
  ];
  const kindsOf = (k) =>
    k === keyOf(here) || k === keyOf(all[2]) ? ['rock'] : [];
  assert.deepEqual(
    likeThis(here.v, all, kindsOf).map((x) => x.v.title),
    ['Artist - Four', 'Third - Three', 'Other - Two', 'Someone - Far']
  );
});

test('queue: after the last one comes the first', () => {
  assert.deepEqual(afterThis(['a', 'b', 'c', 'd'], 2), ['d', 'a', 'b']);
  assert.deepEqual(afterThis(['a'], 0), []);
  assert.deepEqual(afterThis(['a', 'b'], -1), ['a', 'b']);
});

test('queue: mixed, with the open one first and nothing lost', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'];
  const out = mixed(keys, 'c', () => 0);
  assert.equal(out[0], 'c');
  assert.deepEqual([...out].sort(), keys);
  assert.notDeepEqual(out.slice(1), ['a', 'b', 'd', 'e']);
});

beforeEach(() => listVideos('', null, []));
test('queue: Shuffle and back', () => {
  const videos = Array.from({ length: 30 }, (_, i) => video(`Song ${i}`));
  const keys = videos.map(keyOf);
  listVideos('Rock', '/music/videos/rock', videos);
  mixVideos(true, keys[4]);
  const { keys: now, ordered } = useVideoList.getState();
  assert.equal(now[0], keys[4]);
  assert.notDeepEqual(now, keys);
  assert.deepEqual(ordered, keys);
  mixVideos(true, keys[9]);
  assert.deepEqual(useVideoList.getState().ordered, keys);
  mixVideos(false, keys[9]);
  assert.deepEqual(useVideoList.getState().keys, keys);
  // A new list is in its own order again.
  mixVideos(true, keys[4]);
  listVideos('Other', null, videos.slice(0, 2));
  assert.equal(useVideoList.getState().ordered, null);
});

// ------------------------------------------------------------ addresses

test('address: the videos page, its kinds and its search', () => {
  assert.equal(musicVideosPath(null), '/music/videos');
  assert.equal(musicVideosPath('rock'), '/music/videos/rock');
  assert.equal(musicVideosPath(null, ' a b '), '/music/videos/all/a%20b');
  assert.deepEqual(musicPageOf('/music/videos'), { page: 'videos' });
  assert.deepEqual(musicPageOf('/music/videos/rock'), {
    page: 'videos',
    genre: 'rock',
  });
  for (const words of ['AC/DC live', '..', '50% off?', '#1 "hit"']) {
    const p = musicPageOf(musicVideosPath('metal', words));
    assert.equal(p?.page, 'videos');
    assert.equal(p?.genre, 'metal');
  }
  assert.deepEqual(musicPageOf('/music/videos/all/AC%20DC'), {
    page: 'videos',
    query: 'AC DC',
  });
  assert.equal(musicPageOf('/music/videos/nothing'), null);
  assert.equal(musicPageOf('/music/videos/all/a/b'), null);
});

test('address: a music video', () => {
  const path = musicVideoPath('A/B & C', 'song_metadata');
  assert.deepEqual(musicPageOf(path), {
    page: 'video',
    name: 'A/B & C',
    identifier: 'song_metadata',
  });
  assert.equal(musicPageOf('/music/video/Publisher'), null);
});
