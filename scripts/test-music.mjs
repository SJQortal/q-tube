// Music: reading the rows of Ear-Bump, Q-Music and Q-Share, genres, repeats, artists, search and
// addresses (src/qt/lib/music/).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-music.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSpeechGenre, readMusicGenres } from '../src/qt/lib/music/genres.ts';
import {
  albumsWith,
  artistsWith,
  buildLibrary,
  genresWith,
  searchMusic,
  songsOfArtist,
  songsWith,
  withoutRepeats,
} from '../src/qt/lib/music/library.ts';
import {
  albumFromRow,
  albumTracks,
  readGenreList,
  songFields,
  songFromRow,
} from '../src/qt/lib/music/parse.ts';
import {
  albumPath,
  artistPath,
  musicPageOf,
  musicSearchPath,
  songPath,
} from '../src/qt/lib/music/paths.ts';
import {
  artistKey,
  cleanArtist,
  decoded,
  isTalk,
  line,
} from '../src/qt/lib/music/text.ts';

const row = (identifier, title, description, more = {}) => ({
  name: 'Publisher',
  service: 'AUDIO',
  identifier,
  size: 5_000_000,
  created: 1_700_000_000_000,
  metadata: { title, description },
  ...more,
});
const eb = (title, description, more) =>
  songFromRow(
    row('earbump_song_x_AAAAAAAA', title, description, more),
    'earbump'
  );
const qm = (title, description, more) =>
  songFromRow(
    row('enjoymusic_song_x_aaaaaaaa', title, description, more),
    'qmusic'
  );

test('an Ear-Bump song, old and new', () => {
  const old = eb('Blast Off', 'title=Blast Off;author=Lettuce');
  assert.equal(old.title, 'Blast Off');
  assert.equal(old.artist, 'Lettuce');
  assert.equal(old.key, 'AUDIO/Publisher/earbump_song_x_AAAAAAAA');
  assert.deepEqual(old.cover, {
    service: 'THUMBNAIL',
    name: 'Publisher',
    identifier: 'earbump_song_x_AAAAAAAA',
  });
  const now = eb(
    'One',
    'v=earbump1;rev=abc;genre=R%26B%2FSoul;releaseDate=2026-12-17;author=A%20B'
  );
  assert.equal(now.artist, 'A B');
  assert.deepEqual(now.genres, ['rnb']);
});

test('a Q-Music song: encoded words, its album, a title that is a file of an album', () => {
  const s = qm(
    '02 Skies On Fire',
    'title=02%20Skies%20On%20Fire;author=AC%2FDC;album=Black%20Ice;genre=Rock'
  );
  assert.deepEqual(
    [s.title, s.track, s.artist, s.album],
    ['Skies On Fire', 2, 'AC/DC', 'Black Ice']
  );
  const of = qm(
    'Best Of (2003) — CD2 · 15 Louis Armstrong - Love Is Here.mp3',
    'author=Publisher;album=Best%20Of%20(2003)%20%E2%80%94%20CD2'
  );
  assert.deepEqual(
    [of.title, of.track, of.artist],
    ['Love Is Here', 15, 'Louis Armstrong']
  );
  // The album's name was cut before the CD.
  const cut = qm(
    'Best Of (2003) — CD2 · 07 Louis Armstrong - Falling.mp3',
    'author=Publisher;album=Best%20Of%20(2003)'
  );
  assert.deepEqual(
    [cut.title, cut.track, cut.artist],
    ['Falling', 7, 'Louis Armstrong']
  );
});

test('a value that holds a ";", and descriptions cut in the middle', () => {
  assert.equal(songFields('title=A;B;author=C').title, 'A;B');
  assert.equal(songFields('album=Two%20CDs;publi').album, 'Two CDs');
  assert.equal(songFields('notes=Neo%2C%2').notes, 'Neo,');
  assert.equal(decoded('Dau%C3'), 'Dau');
  assert.equal(decoded('100% sure'), '100% sure');
});

test('numbers that belong to the title stay', () => {
  assert.equal(eb('99 Luftballons', 'author=Nena').title, '99 Luftballons');
  assert.equal(eb('24-7', 'author=X').title, '24-7');
  assert.equal(eb('1979', 'author=X').title, '1979');
  assert.equal(eb('06. Invisible Love', 'author=X').title, 'Invisible Love');
});

test('deleted, blocked and broken rows are no songs', () => {
  assert.equal(eb(' ', ' ', { size: 32 }), null);
  assert.equal(eb('A', '', { status: { status: 'BLOCKED' } }), null);
  assert.equal(eb('A', '', { identifier: 'something_else' }), null);
  assert.equal(eb('A', '', { identifier: 'earbump_song_../../x' }), null);
  assert.equal(eb('A', '', { created: 'x' }), null);
  assert.equal(songFromRow(null, 'earbump'), null);
  for (const metadata of [undefined, null, {}, { title: 5, description: {} }])
    assert.doesNotThrow(() => eb('A', '', { metadata }));
});

test('a song listed without details is named after its identifier', () => {
  const s = songFromRow(
    row('enjoymusic_song_into_the_ocean_4f2f3f64', undefined, undefined, {
      metadata: undefined,
    }),
    'qmusic'
  );
  assert.equal(s.title, 'Into the ocean');
  assert.equal(s.artist, null);
  assert.equal(s.bare, true);
});

test('long and hostile text is one short line', () => {
  assert.ok(eb('x'.repeat(5000), '').title.length <= 160);
  assert.equal(line('a\u202eb\n\tc\u0000'), 'a b c');
});

test('speech is told from music', () => {
  assert.ok(isTalk('WOEIH Podcast 136'));
  assert.ok(isTalk('Mark Chapter 15'));
  assert.ok(isTalk('Luke 3'));
  assert.ok(isTalk('Herman und Popp - Stabil durch den Wandel - Podcas'));
  assert.ok(isTalk('ETM Episode 12'));
  assert.ok(!isTalk('A State of Trance Episode 010'));
  assert.ok(!isTalk('Talk Talk'));
  assert.ok(!isTalk('Mark Knopfler'));
  assert.ok(isSpeechGenre('Spoken Word'));
  assert.equal(eb('X', 'author=Y;genre=podcast').talk, true);
  // A genre of music decides over a word in the title.
  assert.equal(eb('The Podcast', 'author=Y;genre=Hip-Hop').talk, undefined);
  // A publisher of speech, unless it says that it is music.
  const name = 'What On Earth Is Happening';
  assert.equal(eb('Part III', 'author=Y', { name }).talk, true);
  assert.equal(eb('A', 'author=Y;genre=Rock', { name }).talk, undefined);
});

test('the genres of older songs come from the list', () => {
  const list = readGenreList({ metal: 'AAAAAAAABBBBBBBB', talk: 'CCCCCCCC' });
  const one = (id) =>
    songFromRow(row(`earbump_song_x_${id}`, 'A', 'author=B'), 'earbump', list);
  assert.deepEqual(one('BBBBBBBB').genres, ['metal']);
  assert.equal(one('CCCCCCCC').talk, true);
  assert.deepEqual(one('DDDDDDDD').genres, []);
  // It decides over a word in the title.
  const lecture = (id) =>
    songFromRow(row(`earbump_song_x_${id}`, 'The Lecture'), 'earbump', list);
  assert.equal(lecture('BBBBBBBB').talk, undefined);
  assert.equal(lecture('DDDDDDDD').talk, true);
});

test('genres in many spellings', () => {
  const is = (text, ...genres) =>
    assert.deepEqual(readMusicGenres(text), genres, text);
  is('hip hop', 'hiphop');
  is('Hip-Hop/Rap', 'hiphop');
  is('R&B', 'rnb');
  is('R&B/Soul', 'rnb');
  is('Hardrock', 'rock');
  is('Rock & Metal', 'rock', 'metal');
  is('Hard Rock, Blues Rock', 'rock', 'blues');
  is('Alternative & Indie', 'alternative');
  is('Punk Rock', 'punk');
  is('Pop Rock', 'pop', 'rock');
  is('Trip Hop', 'ambient');
  is('Reggaeton', 'latin');
  is('Reggae & Dub', 'reggae');
  is('Drum & Bass', 'electronic');
  is('Uncategorized');
  is('constructor');
  is('');
  is(null);
});

test('artists: the same one in other spellings, and those that are none', () => {
  assert.equal(artistKey('The Beatles'), artistKey('beatles'));
  assert.equal(artistKey('Beyoncé feat. Jay-Z'), artistKey('Beyonce'));
  assert.equal(artistKey('The The'), 'the');
  assert.equal(artistKey('!!!'), '!!!');
  assert.equal(cleanArtist('unknown'), null);
  assert.equal(cleanArtist('Various Artists'), null);
  assert.equal(cleanArtist('08_04_2018'), null);
  assert.equal(cleanArtist('10cc'), '10cc');
  assert.equal(cleanArtist('02'), null);
  assert.equal(cleanArtist('CD2'), null);
  assert.equal(cleanArtist('311'), '311');
  assert.equal(cleanArtist('The Yopilax (Copyright 2025)'), 'The Yopilax');
});

const share = (title, description, more = {}) =>
  albumFromRow(
    row('qshare_file_some-share_AbCdEf_metadata', title, description, {
      service: 'DOCUMENT',
      size: 800,
      ...more,
    })
  );

test('shares filed under Music are albums', () => {
  const a = share(
    'Enigma - Voyageur (2003)',
    '**cat:3;sub:301**Enigma - Voyageur (2003). 11 tracks · 47:17. From Enigma & Beyond › Enigma.'
  );
  assert.deepEqual(
    [a.artist, a.title, a.year, a.trackCount, a.length],
    ['Enigma', 'Voyageur (2003)', 2003, 11, '47:17']
  );
  assert.deepEqual(
    share('Mortal Wombat', '**cat:3;sub:301;sub2:30112**A tale.').genres,
    ['metal']
  );
  assert.ok(share('Swan Lake', '**cat:3****cat:301****cat:30103**Ballet'));
  assert.equal(share('A lesson', '**cat:3****cat:308**Chinese'), null);
  assert.equal(share('A film', '**cat:4;sub:301**x'), null);
  assert.equal(share('Show', '**cat:3;sub:302**x'), null);
  assert.equal(
    share('Mark Chapter 15', '**cat:3;sub:301**x', { name: 'The Bible' }),
    null
  );
  assert.equal(share('A', '**cat:3;sub:301**', { size: 32 }), null);
});

const file = (filename, more = {}) => ({
  filename,
  identifier: `id_${filename.length}_${[...filename].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1e9, 7)}`,
  name: 'Publisher',
  service: 'FILE',
  mimetype: 'audio/mpeg',
  size: 1000,
  ...more,
});
const tracksOf = (files, title = 'Some Share') =>
  albumTracks({ title, files }, share(title, '**cat:3;sub:301**x')).tracks.map(
    (t) => [t.title, t.artist]
  );

test('the tracks of a share: which side is the artist', () => {
  assert.deepEqual(
    tracksOf(
      [
        'ABBA - Waterloo.mp3',
        'ABBA - Fernando.mp3',
        'Boney M. - Rasputin.mp3',
      ].map((f) => file(f))
    ),
    [
      ['Waterloo', 'ABBA'],
      ['Fernando', 'ABBA'],
      ['Rasputin', 'Boney M.'],
    ]
  );
  assert.deepEqual(
    tracksOf(
      ['01 - Ebb - Julia Kent.mp3', '02 - Fall - Julia Kent.mp3'].map((f) =>
        file(f)
      )
    ),
    [
      ['Ebb', 'Julia Kent'],
      ['Fall', 'Julia Kent'],
    ]
  );
  assert.deepEqual(
    tracksOf(
      ['Her_Peace_master.mp3'].map((f) => file(f)),
      'Her Peace'
    ),
    [['Her Peace', null]]
  );
});

test('numbers of tracks: their own when most have one, else their places', () => {
  const numbers = (...names) =>
    albumTracks(
      { files: names.map((n) => file(n)) },
      share('X', '**cat:3;sub:301**x')
    ).tracks.map((t) => t.track);
  assert.deepEqual(numbers('03 A.mp3', '04 B.mp3', '05 C.mp3'), [3, 4, 5]);
  assert.deepEqual(numbers('05. A.mp3', 'B.mp3', 'C.mp3'), [1, 2, 3]);
});

test('only audio is a track; a picture is the cover; broken files are left out', () => {
  const album = share('X', '**cat:3;sub:301**x');
  const doc = {
    files: [
      file('a.mp3'),
      file('b.flac', { mimetype: '' }),
      file('c.zip', { mimetype: 'application/zip' }),
      file('cover.jpg', { mimetype: 'image/jpeg', identifier: 'pic' }),
      null,
      5,
      file('d.mp3', { service: 'APP' }),
      file('e.mp3', { identifier: '../x' }),
    ],
  };
  const read = albumTracks(doc, album);
  assert.equal(read.tracks.length, 2);
  assert.equal(read.cover.identifier, 'pic');
  assert.equal(
    albumTracks(
      { files: [file('c.zip', { mimetype: 'application/zip' })] },
      album
    ).tracks.length,
    0
  );
  for (const bad of [null, 5, 'D', {}, { files: 'x' }])
    assert.equal(albumTracks(bad, album), null);
});

const song = (title, artist, more = {}) => ({
  key: `AUDIO/P/${title}${more.created ?? 1}`,
  service: 'AUDIO',
  name: 'P',
  identifier: `${title}${more.created ?? 1}`,
  source: 'qmusic',
  title,
  artist,
  album: null,
  genres: [],
  cover: null,
  size: 5,
  created: 1,
  ...more,
});

test('repeats: the newest stays, with the genre another one has', () => {
  const lib = buildLibrary({
    songs: [
      song('Halo', 'Beyoncé', { genres: ['pop'] }),
      song('HALO', 'Beyonce', { created: 9 }),
      song('Halo', 'Someone', { created: 3 }),
    ],
    albums: [],
    read: new Map(),
    hidden: new Set(),
  });
  assert.equal(lib.songs.length, 2);
  assert.equal(lib.songs[0].created, 9);
  assert.deepEqual(lib.songs[0].genres, ['pop']);
  assert.equal(lib.byKey.size, 3);
  // Intros of one artist are different songs, unless they are the same file.
  assert.equal(
    withoutRepeats([
      song('Intro', 'A'),
      song('Intro', 'A', { size: 6 }),
      song('Intro', 'A'),
    ]).length,
    2
  );
  // Without an artist only the publisher tells.
  assert.equal(
    withoutRepeats([song('Dawn', null), song('Dawn', null, { name: 'Q' })])
      .length,
    2
  );
});

test('songs that only look like repeats', () => {
  // Without details a title is the beginning of the real one.
  assert.equal(
    withoutRepeats([
      song('Melodic techno progr', null, { bare: true, created: 1 }),
      song('Melodic techno progr', null, { bare: true, created: 2 }),
    ]).length,
    2
  );
  // Parts of one album with the same title: their numbers tell them apart.
  const part = (track, more) =>
    song('Waking Up', 'A', { track, album: 'M', created: track, ...more });
  assert.deepEqual(
    withoutRepeats([part(1), part(2), part(2, { created: 9 })]).map(
      (s) => s.title
    ),
    ['Waking Up (1)', 'Waking Up (2)']
  );
  // The same song with its number on another album, or without one.
  assert.deepEqual(
    withoutRepeats([
      part(1),
      part(7, { album: 'Best of' }),
      song('Waking Up', 'A'),
    ]).map((s) => s.title),
    ['Waking Up']
  );
});

test('hidden channels and speech are left out, and a repeat of a hidden one shows', () => {
  const lib = buildLibrary({
    songs: [
      song('A', 'X', { name: 'Bad', created: 5 }),
      song('A', 'X'),
      song('Show', 'X', { talk: true }),
    ],
    albums: [],
    read: new Map(),
    hidden: new Set(['bad']),
  });
  assert.deepEqual(
    lib.songs.map((s) => s.name),
    ['P']
  );
});

test("an artist's picture: the newest of its own songs, an album's only without one", () => {
  const pic = (key) => ({ key });
  const cover = (...songs) =>
    buildLibrary({ songs, albums: [], read: new Map(), hidden: new Set() })
      .artists[0].cover?.key;
  const own = song('A', 'X', { created: 1, cover: pic('own') });
  const newer = song('B', 'X', { created: 2, cover: pic('newer') });
  const track = song('C', 'X', {
    created: 3,
    cover: pic('album'),
    albumKey: 'DOCUMENT/P/a',
  });
  assert.equal(cover(own, newer, track), 'newer');
  assert.equal(cover(track), 'album');
});

test('search: all words, accents or not, the title first; tracks of read albums too', () => {
  const album = share('World Hits', '**cat:3;sub:301**x');
  const read = albumTracks(
    {
      files: [
        file('Adele - Hello.mp3'),
        file('Adele - Skyfall.mp3'),
        file('ABBA - SOS.mp3'),
      ],
    },
    album
  );
  const lib = buildLibrary({
    songs: [song('Say Hello', 'Žana'), song('Gölä live', 'X')],
    albums: [album],
    read: new Map([[album.key, read]]),
    hidden: new Set(),
  });
  assert.deepEqual(
    searchMusic(lib, 'hello').songs.map((s) => s.title),
    ['Hello', 'Say Hello']
  );
  assert.equal(searchMusic(lib, 'zana HEL').songs.length, 1);
  assert.equal(searchMusic(lib, 'gola').songs.length, 1);
  assert.equal(searchMusic(lib, 'hello zebra').songs.length, 0);
  assert.equal(searchMusic(lib, 'adele').artists[0].songs, 2);
  assert.equal(searchMusic(lib, 'world').albums.length, 1);
  assert.equal(searchMusic(lib, '  ').songs.length, 0);
  assert.equal(songsOfArtist(lib, 'adele').length, 2);
});

test('the field of one list: what has the words, in the order of the list', () => {
  const album = share('World Hits', '**cat:3;sub:301**x');
  const lib = buildLibrary({
    songs: [
      song('Say Hello', 'Žana'),
      song('Gölä live', 'X'),
      song('Hello', 'Y'),
    ],
    albums: [album, share('Quiet Evening', '**cat:3;sub:301**x')],
    read: new Map(),
    hidden: new Set(),
  });
  const titles = (list) => list.map((x) => x.title);
  // (The search of all Music has the title that is just this first.)
  assert.deepEqual(titles(songsWith(lib.songs, 'hello')), [
    'Say Hello',
    'Hello',
  ]);
  assert.deepEqual(titles(searchMusic(lib, 'hello').songs), [
    'Hello',
    'Say Hello',
  ]);
  assert.deepEqual(titles(songsWith(lib.songs, 'GOLA li')), ['Gölä live']);
  assert.deepEqual(titles(songsWith(lib.songs, 'hello zebra')), []);
  assert.deepEqual(titles(albumsWith(lib.albums, 'world')), ['World Hits']);
  assert.deepEqual(
    artistsWith(lib.artists, 'zana').map((a) => a.name),
    ['Žana']
  );
  // Without words it is the same list, not a copy.
  assert.equal(songsWith(lib.songs, '  '), lib.songs);
});

test('genres are found by their name', () => {
  const genres = ['rock', 'jazz', 'electronic'].map((genre) => ({
    genre,
    songs: 1,
    albums: 0,
  }));
  assert.deepEqual(
    genresWith(genres, 'ja').map((g) => g.genre),
    ['jazz']
  );
  assert.equal(genresWith(genres, 'polka').length, 0);
});

test('addresses go there and back', () => {
  const a = { name: 'A B/C', identifier: 'qshare_file_x_1_metadata' };
  assert.deepEqual(musicPageOf(albumPath(a)), { page: 'album', ...a });
  assert.deepEqual(
    musicPageOf(
      songPath({
        name: 'x',
        identifier: 't1',
        albumKey: `${a.name}/${a.identifier}`,
      })
    ),
    { page: 'album', ...a, track: 't1' }
  );
  assert.deepEqual(musicPageOf(songPath({ name: 'x', identifier: 'i' })), {
    page: 'song',
    name: 'x',
    identifier: 'i',
  });
  assert.deepEqual(musicPageOf(artistPath('AC/DC')), {
    page: 'artist',
    artist: 'ac dc',
  });
  assert.deepEqual(musicPageOf(musicSearchPath('a/b c')), {
    page: 'search',
    query: 'a b c',
  });
  assert.deepEqual(musicPageOf('/music/'), { page: 'home' });
  assert.deepEqual(musicPageOf('/music/new'), { page: 'new' });
  assert.deepEqual(musicPageOf('/music/genre/rock'), {
    page: 'genre',
    genre: 'rock',
  });
  for (const bad of [
    '/music/genre/constructor',
    '/music/nothing',
    '/music/song/a',
    '/music/%',
    '/musical',
    '/',
  ])
    assert.equal(musicPageOf(bad), null, bad);
});
