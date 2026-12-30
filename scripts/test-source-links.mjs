// Where something from another Q-App opens in that app (src/qt/lib/sources/links.ts): its address,
// what it falls back to, and what never becomes an address.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-source-links.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { appAddress } from '../src/qt/lib/appLinks.ts';
import {
  albumFromRow,
  albumTracks,
  earbumpArtist,
  songFromRow,
  SOURCE_NAMES,
} from '../src/qt/lib/music/parse.ts';
import {
  commentTarget,
  songTarget,
  sourceTarget,
  webAddress,
} from '../src/qt/lib/sources/links.ts';
import {
  entryText,
  opensText,
  writtenText,
} from '../src/qt/lib/sources/words.ts';
import { qdnSubject } from '../src/qt/lib/tqc1.ts';

// threads.ts takes one function of core.ts, for the keys of older comments: not asked for here.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === './core'
      ? {
          url: 'data:text/javascript,export const qtubeHash = null;',
          shortCircuit: true,
        }
      : next(specifier, context),
});
const { threadFor, videoThread } = await import('../src/qt/lib/threads.ts');

const row = (identifier, title, description, more = {}) => ({
  service: 'AUDIO',
  name: 'Some Publisher',
  identifier,
  size: 5_000_000,
  created: 1_760_000_000_000,
  metadata: { title, description },
  ...more,
});
const eb = (description, more) =>
  songFromRow(
    row('earbump_song_some_song_AAAAAAAA', 'Some Song', description, more),
    'earbump'
  );
const link = (item) => sourceTarget(item)?.link ?? null;

test('an Ear-Bump song opens the list of its artist there', () => {
  assert.deepEqual(songTarget(eb('title=Some Song;author=Some Artist')), {
    app: 'Ear-Bump',
    link: 'qortal://APP/earbump/all-songs/Some%20Artist',
    opens: 'artist',
  });
});

test('that list goes by the name as Ear-Bump reads it, not as it is shown here', () => {
  // Shown without the copyright line; the page there has it in its name.
  const s = eb('title=Some Song;author= Some Artist © 2019 Label ');
  assert.equal(s.artist, 'Some Artist');
  assert.equal(
    songTarget(s).link,
    'qortal://APP/earbump/all-songs/Some%20Artist%20%C2%A9%202019%20Label'
  );
  // Ear-Bump knows `author` only, stops at a second "=", and takes the last one.
  assert.equal(earbumpArtist('artist=Some Artist'), '');
  assert.equal(earbumpArtist('author=A=B'), 'A');
  assert.equal(earbumpArtist('author=A;title=T; author =B'), 'B');
  assert.equal(earbumpArtist('author=;title=T'), '');
  for (const none of [null, undefined, '', ';;=;'])
    assert.equal(earbumpArtist(none), '');
});

test('without an artist it can list, the songs of the publisher', () => {
  const publisher = {
    app: 'Ear-Bump',
    link: 'qortal://APP/earbump/publishers/Some%20Publisher',
    opens: 'publisher',
  };
  for (const description of [
    'title=Some Song',
    // A newer song has it encoded, which that app does not read back.
    'v=earbump1;rev=abc;author=Some%20Artist',
    'author=AC/DC',
    'author=..',
  ])
    assert.deepEqual(songTarget(eb(description)), publisher, description);
  // Kept on this device before the artist was kept with it.
  const { listedAs, ...older } = eb('author=Some Artist');
  assert.equal(listedAs, 'Some Artist');
  assert.deepEqual(songTarget(older), publisher);
});

test('that app decodes a name twice: one with a "%" is no link', () => {
  assert.equal(songTarget(eb('', { name: '100% Songs' })), null);
  assert.equal(
    songTarget(eb('author=Some Artist', { name: '100% Songs' })).opens,
    'artist'
  );
});

test('a Q-Music song opens its own page', () => {
  const s = songFromRow(
    row('enjoymusic_song_some_song_aaaaaaaa', 'Some Song', 'author=A%20B'),
    'qmusic'
  );
  assert.equal(s.listedAs, undefined);
  assert.deepEqual(songTarget(s), {
    app: 'Q-Music',
    link: 'qortal://APP/Q-Music/songs/Some%20Publisher/enjoymusic_song_some_song_aaaaaaaa',
    opens: 'song',
  });
});

test('a track of a share opens the share in Q-Share', () => {
  const album = albumFromRow({
    ...row(
      'qshare_file_some_album_AbC123_metadata',
      'Some Album',
      '**cat:3;sub:301;**An album'
    ),
    service: 'DOCUMENT',
    name: 'Name/With Slash'.replace('/', ' '),
  });
  const { tracks } = albumTracks(
    {
      title: 'Some Album',
      files: [
        {
          name: 'Other Publisher',
          identifier: 'qshare_file_track_1',
          service: 'FILE',
          filename: '01 Some Track.mp3',
          mimetype: 'audio/mpeg',
          size: 5,
        },
      ],
    },
    album
  );
  const share = {
    app: 'Q-Share',
    link: 'qortal://APP/Q-Share/share/Name%20With%20Slash/qshare_file_some_album_AbC123_metadata',
    opens: 'album',
  };
  assert.deepEqual(songTarget(tracks[0]), share);
  assert.deepEqual(sourceTarget({ source: 'qshare', ...album }), share);
  assert.equal(songTarget({ ...tracks[0], albumKey: undefined }), null);
});

test('the names of the apps are the ones the lists of songs use', () => {
  assert.deepEqual(SOURCE_NAMES, {
    earbump: 'Ear-Bump',
    qmusic: 'Q-Music',
    qshare: 'Q-Share',
    qtube: 'Q-Tube',
  });
});

test('a title, one of its episodes and a person in Subscreen', () => {
  const film = {
    source: 'subscreen',
    service: 'DOCUMENT',
    name: 'Some Publisher',
    identifier: 'qtube_vid_some_film_x1_metadata',
  };
  const page =
    'qortal://APP/Subscreen/title/DOCUMENT/Some%20Publisher/qtube_vid_some_film_x1_metadata';
  assert.deepEqual(sourceTarget(film), {
    app: 'Subscreen',
    link: page,
    opens: 'title',
  });
  assert.equal(link({ ...film, episode: 0 }), `${page}?episode=0`);
  assert.equal(link({ ...film, episode: 12 }), `${page}?episode=12`);
  for (const episode of [-1, 1.5, NaN, undefined])
    assert.equal(link({ ...film, episode }), page);
  assert.equal(
    link({ source: 'subscreen', person: "some o'person" }),
    'qortal://APP/Subscreen/person/some%20o%27person'
  );
});

test('an episode in SubWire, by its publisher and identifier', () => {
  assert.deepEqual(
    sourceTarget({
      source: 'subwire',
      name: 'Some Show',
      identifier: 'subwire-article-abc123',
    }),
    {
      app: 'SubWire',
      link: 'qortal://APP/SubWire/publication/Some%20Show/subwire-article-abc123',
      opens: 'episode',
    }
  );
});

test('a comment opens where it was written: Torq the comment, Subscreen the title', () => {
  const c = {
    name: 'Some Reader',
    identifier: 'tqc1-0123456789abcdef-0-abcdefghijkl',
  };
  const about = (service, identifier) => ({
    subject: qdnSubject(service, 'Some Publisher', identifier),
    publisher: 'Some Publisher',
    screen: true,
  });
  const film = about('DOCUMENT', 'qtube_vid_some_film_x1_metadata');
  assert.deepEqual(commentTarget({ ...c, app: 'Torq' }, film), {
    app: 'Torq',
    link: `qortal://APP/Torq/post/Some%20Reader/${c.identifier}`,
    opens: 'comment',
  });
  // (The subject has the publisher's name in small letters.)
  assert.equal(
    commentTarget({ ...c, app: 'subscreen' }, film).link,
    'qortal://APP/Subscreen/title/DOCUMENT/Some%20Publisher/qtube_vid_some_film_x1_metadata'
  );
  const series = about('PLAYLIST', 'qtube_playlist_some_show_x1');
  assert.equal(
    commentTarget({ ...c, app: 'Subscreen' }, series).link,
    'qortal://APP/Subscreen/title/PLAYLIST/Some%20Publisher/qtube_playlist_some_show_x1'
  );
  assert.equal(
    commentTarget(
      { ...c, app: 'Subscreen' },
      {
        subject: 'app:subscreen:subscreen_series_some_show',
        publisher: '',
        screen: true,
      }
    ).link,
    'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_some_show'
  );
  // Not about a title, or an app nobody here knows the addresses of.
  assert.equal(commentTarget({ ...c, app: 'Subscreen' }), null);
  assert.equal(
    commentTarget({ ...c, app: 'Subscreen' }, { ...film, screen: false }),
    null
  );
  for (const app of ['Some App', '', null, undefined])
    assert.equal(commentTarget({ ...c, app }, film), null);
});

test('every thread of a movie or series says so: its comments and those under a Super Like', () => {
  const from = (thread) =>
    commentTarget(
      {
        app: 'Subscreen',
        name: 'Some Reader',
        identifier: 'tqc1-0123456789abcdef-0-abcdefghijkl',
      },
      thread
    )?.link ?? null;
  const video = {
    name: 'Some Publisher',
    metadataId: 'qtube_vid_some_film_x1_metadata',
  };
  const page =
    'qortal://APP/Subscreen/title/DOCUMENT/Some%20Publisher/qtube_vid_some_film_x1_metadata';
  const ref = {
    service: 'DOCUMENT',
    name: 'Some Publisher',
    identifier: 'qtube_vid_some_film_x1_metadata',
  };
  // The answers to a Super Like are in the video's own thread, made from the video.
  assert.equal(from(videoThread({ ...video, screen: true })), page);
  assert.equal(from(threadFor({ ref, screen: true })), page);
  assert.equal(from(threadFor({ ref, screen: true }, { ref })), page);
  // Any other video has no page there.
  assert.equal(from(videoThread(video)), null);
  assert.equal(from(threadFor({ ref })), null);
  // A series is one always.
  const series = { service: 'PLAYLIST', name: 'Some Publisher' };
  assert.equal(
    from(threadFor({ ref: { ...series, identifier: 'qtube_playlist_a_x1' } })),
    'qortal://APP/Subscreen/title/PLAYLIST/Some%20Publisher/qtube_playlist_a_x1'
  );
  assert.equal(
    from(
      threadFor({
        ref: { ...series, identifier: 'subscreen_series_some_show' },
      })
    ),
    'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_some_show'
  );
});

test('a comment written in SubWire opens the episode it is about', () => {
  const c = {
    app: 'SubWire',
    name: 'Some Reader',
    identifier: 'tqc1-0123456789abcdef-0-abcdefghijkl',
  };
  const about = (identifier) =>
    videoThread({ name: 'Some Show', metadataId: identifier });
  const episode = '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-aBcDeF-gHiJkL';
  assert.deepEqual(commentTarget(c, about(episode)), {
    app: 'SubWire',
    link: `qortal://APP/SubWire/publication/Some%20Show/${episode}`,
    opens: 'episode',
  });
  // SubWire has no page of anything else that is shown here.
  assert.equal(
    commentTarget(c, about('qtube_vid_some_film_x1_metadata')),
    null
  );
  assert.equal(commentTarget(c, null), null);
});

test('a menu says when it opens a list or an album, not the song', () => {
  const says = (s) => entryText(songTarget(s));
  const song = songFromRow(
    row('enjoymusic_song_some_song_aaaaaaaa', 'Some Song', 'author=A'),
    'qmusic'
  );
  assert.equal(says(song), 'Open in Q-Music');
  assert.equal(says(eb('author=Some Artist')), 'Open the artist in Ear-Bump');
  assert.equal(says(eb('title=Some Song')), 'Open the publisher in Ear-Bump');
  assert.equal(
    says({ source: 'qshare', albumKey: 'Some Publisher/qshare_file_a_x1' }),
    'Open the album in Q-Share'
  );
  for (const opens of ['song', 'title', 'person', 'episode', 'comment'])
    assert.equal(entryText({ app: 'Some App', opens }), 'Open in Some App');
});

test('the name of an app says what it opens, and on a comment also why it is there', () => {
  const said = new Set();
  for (const opens of [
    'song',
    'artist',
    'publisher',
    'album',
    'title',
    'person',
    'episode',
    'comment',
  ]) {
    const text = opensText({ app: 'Some App', opens });
    assert.match(text, /^Open .+ in Some App$/);
    said.add(text);
  }
  assert.equal(said.size, 8);
  assert.equal(
    writtenText('Torq', { opens: 'comment' }),
    'Written in Torq. Open this comment there.'
  );
  assert.equal(
    writtenText('Subscreen', { opens: 'title' }),
    'Written in Subscreen. Open this title there.'
  );
  assert.equal(
    writtenText('SubWire', { opens: 'episode' }),
    'Written in SubWire. Open this episode there.'
  );
});

test('what would lead elsewhere is no link', () => {
  const bad = [
    '',
    ' ',
    '.',
    '..',
    'a/b',
    '../b',
    'a\\b',
    'a\nb',
    'a\u0000b',
    'a\u0085b',
  ];
  for (const x of bad) {
    for (const source of ['qmusic', 'qshare', 'subwire', 'torq']) {
      assert.equal(link({ source, name: x, identifier: 'some_id' }), null);
      assert.equal(link({ source, name: 'Some Name', identifier: x }), null);
    }
    assert.equal(
      link({ source: 'earbump', name: x, identifier: 'some_id' }),
      null
    );
    for (const wrong of [{ service: x }, { name: x }, { identifier: x }])
      assert.equal(
        link({
          source: 'subscreen',
          service: 'DOCUMENT',
          name: 'Some Name',
          identifier: 'some_id',
          ...wrong,
        }),
        null
      );
  }
});

test('every part stays one part', () => {
  const name = `A&B ?#%2F'()!*…`;
  const got = link({ source: 'qmusic', name, identifier: 'some id.' });
  const parts = got.split('/').slice(5);
  assert.deepEqual(parts.map(decodeURIComponent), [name, 'some id.']);
  assert.match(parts.join(''), /^[A-Za-z0-9%_~-]+$/);
});

test('outside Hub and GO: the page of a gateway, or of the node', () => {
  const song = 'qortal://APP/Q-Music/songs/Some%20Name/some_id';
  assert.equal(
    webAddress(song, 'gateway', true),
    '/APP/Q-Music/songs/Some%20Name/some_id'
  );
  assert.equal(
    webAddress(song, 'render', true),
    '/render/APP/Q-Music/songs/Some%20Name/some_id'
  );
  assert.equal(
    webAddress('qortal://APP/Subscreen/title/A/B/C?episode=2', 'gateway', true),
    '/APP/Subscreen/title/A/B/C?episode=2'
  );
  assert.equal(
    webAddress('qortal://WEBSITE/Some%20Name', 'gateway', true),
    '/WEBSITE/Some%20Name'
  );
  // Written in small letters: a node answers only to the capitals.
  const list = 'qortal://app/earbump/playlists/Some%20Publisher/some_id';
  assert.equal(
    webAddress(list, 'render', true),
    '/render/APP/earbump/playlists/Some%20Publisher/some_id'
  );
  assert.equal(
    webAddress(list, 'gateway', true),
    '/APP/earbump/playlists/Some%20Publisher/some_id'
  );
  assert.equal(
    webAddress('Qortal://website/Some%20Name', 'render', true),
    '/render/WEBSITE/Some%20Name'
  );
  // In the frame of Hub or GO, and in a test: the host opens it.
  assert.equal(webAddress(song, 'render', false), null);
  assert.equal(webAddress(song, undefined, true), null);
  assert.equal(webAddress(song, '', true), null);
});

test('a widget: a gateway has its identifier in the path, a node in the query', () => {
  const widget = appAddress({
    kind: 'WIDGET',
    name: 'Some App',
    identifier: 'go-widget-some thing',
  });
  assert.equal(
    webAddress(widget, 'gateway', true),
    '/APP/Some%20App/go-widget-some%20thing'
  );
  assert.equal(
    webAddress(widget, 'render', true),
    '/render/APP/Some%20App?identifier=go-widget-some%20thing'
  );
  // Before the path in it, with the rest of the query kept as it is.
  assert.equal(
    webAddress(
      'qortal://APP/Some%20App/a/b?x=1%202&identifier=some-id&y=3#z',
      'gateway',
      true
    ),
    '/APP/Some%20App/some-id/a/b?x=1%202&y=3#z'
  );
  // The app itself.
  for (const none of ['', '?identifier=', '?identifier=default', '?identifier'])
    assert.equal(
      webAddress(`qortal://APP/Some%20App${none}`, 'gateway', true),
      '/APP/Some%20App'
    );
  for (const bad of ['..', '.', 'a/b', '..%2F..', '%5Ca'])
    assert.equal(
      webAddress(`qortal://APP/Some%20App?identifier=${bad}`, 'gateway', true),
      null,
      bad
    );
});

test('no other kind of link, and none that steps up the path', () => {
  for (const x of [
    'https://example.com/APP/x',
    'qortal://use-group/action-join/groupid-1',
    'qortal://APP',
    'qortal://APP/../arbitrary/x',
    'qortal://APP/x/%2e%2e/%2E%2E/arbitrary',
    'qortal://APP/x\\..\\y',
    'qortal://APP/%',
  ])
    assert.equal(webAddress(x, 'gateway', true), null, x);
});
