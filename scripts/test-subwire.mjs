// SubWire's episodes among the podcasts: their ids and documents (src/qt/lib/sources/), and which
// video or sound file each of them is (src/qt/lib/podcasts/subwire.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-subwire.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goneKindOf, listingId } from '../src/qt/lib/goneRules.ts';
import { appPathOf } from '../src/qt/lib/appLink.ts';
import * as notes from '../src/qt/lib/notifyRules.ts';
import {
  otherTitle,
  readPodcasts,
  titleIn,
  wholeTitle,
  withTitle,
} from '../src/qt/lib/podcasts/episodes.ts';
import { aboutIn, searchEpisodes } from '../src/qt/lib/podcasts/library.ts';
import {
  podcastPageOf,
  podcastVideoPath,
} from '../src/qt/lib/podcasts/paths.ts';
import { podcastRows, withJoined } from '../src/qt/lib/podcasts/rows.ts';
import {
  askUntilWhole,
  besideTitle,
  isOnlySound,
  joinEpisodes,
  keyOfRow,
  saidIn,
  stampOf,
  subwireItems,
  videoIn,
  videoOf,
  windowsOf,
} from '../src/qt/lib/podcasts/subwire.ts';
import { isFileName } from '../src/qt/lib/podcasts/title.ts';
import { sourceTarget } from '../src/qt/lib/sources/links.ts';
import { plainMarkdown } from '../src/qt/lib/sources/markdown.ts';
import {
  episodeMark,
  isSubwireEpisode,
  listedBy,
  notesBeside,
  readSubwireEpisode,
  soundMark,
  SUBWIRE_EPISODES,
  SUBWIRE_SOUNDS,
  subwireHash,
} from '../src/qt/lib/sources/subwire.ts';
import { videoAt, videoLink } from '../src/qt/lib/startAt.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const T = 1_700_000_000_000;
let n = 0;
const episode = (title, created, more = {}) => ({
  name: 'Publisher',
  identifier: `${SUBWIRE_EPISODES}${`${++n}`.padStart(15, 'a')}-v1`,
  size: 70_000,
  created,
  ...(title && { metadata: { title } }),
  ...more,
});
const video = (title, created, more = {}) => ({
  name: 'Publisher',
  identifier: `qtube_vid_some_${++n}_metadata`,
  size: 90_000,
  created,
  ...(title && { metadata: { title } }),
  ...more,
});
const soundOf = (e, more = {}) => ({
  name: e.name,
  identifier: `${SUBWIRE_SOUNDS}${episodeMark(e.identifier)}-FLtUYOl~iwQaY2-abcdefghijklmno-v1`,
  size: 5_000_000,
  created: e.created - 1000,
  ...more,
});
const none = new Map();
/** What each episode is, by its title. */
const joined = (episodes, sounds, videos, learned = none) => {
  const x = joinEpisodes(episodes, sounds, videos, learned);
  return {
    videos: x.videos.map((v) => [v.episode.identifier, v.video.identifier]),
    sounds: x.sounds.map((e) => e.identifier),
    unsure: x.unsure.map((e) => e.identifier),
    missing: x.missing.map((m) => m.identifier),
  };
};
const nothing = { videos: [], sounds: [], unsure: [], missing: [] };

// ------------------------------------------------------------ ids and addresses

test('the ids of SubWire are made of its hash', () => {
  const kind = [
    subwireHash('subwire', 14),
    subwireHash('SUBWIRE_EPISODE', 6),
    subwireHash('SUBWIRE_ROOT', 14),
  ];
  assert.equal(`${kind.join('-')}-`, SUBWIRE_EPISODES);
  assert.equal(`${kind[0]}-`, SUBWIRE_SOUNDS);
  assert.equal(subwireHash('ARTICLE_AUDIO', 14), 'FLtUYOl~iwQaY2');
});

test('a sound file says which episode it is of', () => {
  const e = episode('One', T);
  assert.equal(soundMark(soundOf(e).identifier), episodeMark(e.identifier));
  assert.equal(soundMark(e.identifier), null);
  assert.equal(soundMark('qtube_vid_some_1'), null);
});

test('an episode has one id, a video has two', () => {
  const { identifier } = episode('One', T);
  assert.equal(listedBy(identifier), identifier);
  assert.equal(listedBy('qtube_vid_some_1'), 'qtube_vid_some_1_metadata');
  assert.equal(
    listedBy('qtube_vid_some_1_metadata'),
    'qtube_vid_some_1_metadata'
  );
  assert.equal(isSubwireEpisode('qtube_vid_some_1_metadata'), false);
  // Deleted ones are known by their rows, as videos are.
  assert.equal(goneKindOf({ service: 'DOCUMENT', identifier }), 'video');
  assert.equal(goneKindOf({ service: 'AUDIO', identifier }), null);
  assert.equal(listingId(identifier), identifier);
});

test('the addresses of an episode, in SubWire and here', () => {
  assert.equal(
    sourceTarget({
      source: 'subwire',
      name: 'Some Publisher',
      identifier: 'a~b-v1',
    }).link,
    'qortal://APP/SubWire/publication/Some%20Publisher/a~b-v1'
  );
  const { identifier } = episode('One', T);
  assert.equal(
    videoLink('Some Publisher', identifier, 90),
    `qortal://APP/Q-Tube/podcasts/video/Some%20Publisher/${identifier}?t=90`
  );
});

test('the link to a sound is read again: pasted into the search, and at a moment', () => {
  const { identifier } = episode('One', T);
  for (const id of [identifier, 'qtube_vid_some_1_metadata']) {
    const read = videoAt(videoLink('Some Publisher', id, 90));
    assert.deepEqual(read, {
      app: 'Q-Tube',
      name: 'Some Publisher',
      id,
      at: 90,
    });
    assert.equal(videoAt(videoLink('Some Publisher', id)).at, null);
    const link = appPathOf(videoLink('Some Publisher', id, 90), ['Q-Tube']);
    assert.equal(link.page, 'video');
    assert.equal(link.name, 'Some Publisher');
    assert.equal(link.id, id);
  }
  const { path } = appPathOf(videoLink('Some Publisher', identifier), [
    'Q-Tube',
  ]);
  assert.equal(path, podcastVideoPath('Some Publisher', identifier));
  assert.deepEqual(podcastPageOf(path), {
    page: 'video',
    name: 'Some Publisher',
    identifier,
  });
});

// ------------------------------------------------------------ the document

const WEBP = 'UklGRiQAAABXRUJQ';
const document = (more = {}) => ({
  type: 'episode',
  published: true,
  title: ' Some Show Episode 4 ',
  subtitle: 'With a guest',
  content: 'Notes with **bold** words',
  coverImage: { name: 'cover.webp', src: WEBP },
  media: [
    {
      service: 'DOCUMENT',
      name: 'Publisher',
      identifier: 'qtube_vid_some_1_metadata',
      mimeType: 'video/mp4',
    },
  ],
  ...more,
});

test('the document of an episode: title, notes, cover and file', () => {
  assert.deepEqual(readSubwireEpisode(document(), 'publisher'), {
    title: 'Some Show Episode 4',
    subtitle: 'With a guest',
    notes: 'Notes with bold words',
    cover: `data:image/webp;base64,${WEBP}`,
    media: {
      identifier: 'qtube_vid_some_1_metadata',
      mimeType: 'video/mp4',
      sound: false,
    },
  });
  const file = (more) => ({ media: [{ ...document().media[0], ...more }] });
  const sound = document(file({ mimeType: 'audio/mpeg' }));
  assert.equal(readSubwireEpisode(sound, 'Publisher').media.sound, true);
});

test('an episode is at the address of a video only when its document names one', () => {
  const read = (more) =>
    videoIn(
      readSubwireEpisode(
        document({ media: [{ ...document().media[0], ...more }] }),
        'Publisher'
      )
    );
  assert.equal(read(), 'qtube_vid_some_1_metadata');
  assert.equal(read({ mimeType: 'audio/mpeg' }), null);
  // Itself, another episode, or no listing of a video: there is nothing to go to.
  for (const identifier of [
    `${SUBWIRE_EPISODES}aaaaaaaaaaaaaaa-v1`,
    'qtube_vid_some_1',
    'qtube_playlist_some_1',
  ])
    assert.equal(read({ identifier }), null);
  assert.equal(videoIn(null), null);
});

test('what is private, no episode, or has nothing to play is not read', () => {
  const read = (more) => readSubwireEpisode(document(more), 'Publisher');
  assert.equal(read({ groupId: 12 }), null);
  assert.equal(read({ encryptedContent: 'abc' }), null);
  assert.equal(read({ published: false }), null);
  assert.equal(read({ type: 'article' }), null);
  assert.equal(read({ media: [] }), null);
  assert.equal(read({ media: undefined }), null);
  assert.equal(read({ media: [{ ...document().media[0], key: 'k' }] }), null);
  for (const doc of [null, 'D', 7, []])
    assert.equal(readSubwireEpisode(doc, 'Publisher'), null);
  // Somebody else's video is not made an episode by it.
  assert.equal(readSubwireEpisode(document(), 'Another'), null);
});

test('only a picture is a cover', () => {
  const cover = (src) =>
    readSubwireEpisode(document({ coverImage: { src } }), 'Publisher').cover;
  assert.equal(cover('/9j/4AAQ'), 'data:image/jpeg;base64,/9j/4AAQ');
  assert.equal(
    cover(`data:image/webp;base64,${WEBP}`),
    `data:image/webp;base64,${WEBP}`
  );
  assert.equal(cover('PHN2ZyBvbmxvYWQ9'), null);
  assert.equal(cover('https://example.org/a.png'), null);
  assert.equal(cover(undefined), null);
});

test('the notes are shown where the description does not have them', () => {
  assert.equal(notesBeside('Some  notes.', 'All of it: some notes!'), '');
  assert.equal(notesBeside('Some notes', 'Something else'), 'Some notes');
  assert.equal(notesBeside('…', ''), '');
});

// ------------------------------------------------------------ Markdown

const markdown = [
  ['# Title\n\nWords', 'Title\n\nWords'],
  [
    '**bold**, *slanted*, _so too_, ~~gone~~, `code`',
    'bold, slanted, so too, gone, code',
  ],
  ['- one\n- two\n  * three', '• one\n• two\n  • three'],
  ['1. one\n2. two', '1. one\n2. two'],
  ['above\n\n---\n\nbelow', 'above\n\nbelow'],
  ['> quoted\n> twice', 'quoted\ntwice'],
  [
    '[Some Show](https://example.org/a_b_c)',
    'Some Show https://example.org/a_b_c',
  ],
  ['[https://example.org](https://example.org)', 'https://example.org'],
  ['[read](qortal://APP/Some-App/a_b)', 'read qortal://APP/Some-App/a_b'],
  ['[press](javascript:alert(1))', 'press'],
  ['[it](https://example.org/a_(b))', 'it https://example.org/a_(b)'],
  ['<https://example.org/x>', 'https://example.org/x'],
  ['![A picture](subwire-image://0)\nWords', 'A picture\nWords'],
  ['some_file_name and 2 * 3 * 4', 'some_file_name and 2 * 3 * 4'],
  [
    'https://example.org/some_long_name_ and _so_',
    'https://example.org/some_long_name_ and so',
  ],
  ['a \\*star\\* and \\_line\\_', 'a *star* and _line_'],
  ['Tom &amp; Ann &lt;3', 'Tom & Ann <3'],
  ['one<br>two<p>three</p>', 'one\ntwothree'],
  ['<script>alert(1)</script><img src=x onerror=alert(1)>Words', 'Words'],
  ['```\ncode here\n```', 'code here'],
  ['0:00 Start\r\n1:30 Next', '0:00 Start\n1:30 Next'],
  ['a\n\n\n\n\nb  \n', 'a\n\nb'],
];
for (const [from, to] of markdown)
  test(`plain text of ${JSON.stringify(from)}`, () =>
    assert.equal(plainMarkdown(from), to));

test('Markdown without an end takes no time', () => {
  for (const bad of ['*', '_', '[', '`', '<', '**a', '![', '> ', '- ', '\\']) {
    const t = performance.now();
    plainMarkdown(bad.repeat(20_000));
    assert.ok(performance.now() - t < 1500, bad);
  }
});

// ------------------------------------------------------------ which video it is

test('the video published right before the episode, also with another title', () => {
  const e = episode('Some Show: the third one', T);
  const right = video('IMG 0042', T - 1400);
  const others = [
    video('Something else', T - 2 * MINUTE),
    video('Later', T + MINUTE),
  ];
  assert.equal(videoOf(e, [...others, right]), right);
  assert.equal(videoOf(e, others), undefined);
});

test('one with the same title counts more than the nearest', () => {
  const e = episode('Some Show 3: “What it is about”', T);
  const right = video('Some Show 3 - What it is about_', T - 90_000);
  assert.equal(videoOf(e, [video('Another', T - 2000), right]), right);
  // Also when the video came a little later.
  const after = video('Some Show 3: What it is about', T + MINUTE);
  assert.equal(videoOf(e, [after]), after);
  // The same title long before is another video.
  const old = video('Some Show 3: What it is about', T - DAY);
  assert.equal(videoOf(e, [old]), undefined);
});

test('an episode that was given another video is that one', () => {
  const e = episode('Some Show 5', T, { updated: T + 3 * DAY });
  const first = video('Take one', T - 1500);
  const second = video('Take two', T + 3 * DAY - 1500);
  assert.equal(videoOf(e, [first, second]), second);
  // Changed without another one: the first stays.
  assert.equal(videoOf(e, [first]), first);
});

test('each episode is one thing: a video, sound, or not known yet', () => {
  const [a, b, c, d] = ['One', 'Two', 'Three', 'Four'].map((t, i) =>
    episode(`Some Show ${t}`, T + i * DAY)
  );
  const v = video('Some Show One', T - 1000);
  assert.deepEqual(joined([a, b, c, d], [soundOf(b)], [v]), {
    ...nothing,
    videos: [[a.identifier, v.identifier]],
    sounds: [b.identifier],
    unsure: [c.identifier, d.identifier],
  });
});

test('nothing deleted shows', () => {
  const gone = episode('Gone', T, { size: 32 });
  const its = video('Gone', T - 1000);
  assert.deepEqual(joined([gone], [], [its]), nothing);
  // The episode is still there, and its video or its sound is not.
  const e = episode('Some Show', T);
  assert.deepEqual(joined([e], [], [{ ...its, size: 32 }]), nothing);
  // (It can have been given a video instead: that is in its document.)
  const sound = soundOf(e, { size: 32 });
  assert.deepEqual(joined([e], [sound], []), {
    ...nothing,
    unsure: [e.identifier],
  });
  const said = (identifier) =>
    new Map([
      [
        keyOfRow(e),
        { at: T, title: 'Some Show', file: { identifier, sound: true } },
      ],
    ]);
  assert.deepEqual(joined([e], [sound], [], said(sound.identifier)), nothing);
});

const anotherSound = (e, more) => {
  const { identifier, ...row } = soundOf(e, more);
  return {
    ...row,
    identifier: identifier.replace('abcdefghijklmno', 'ponmlkjihgfedcb'),
  };
};
test('an episode that was given another sound is still there', () => {
  const e = episode('Some Show 5', T, { updated: T + 3 * DAY });
  const old = soundOf(e, { size: 32 });
  const now = anotherSound(e, { created: T + 3 * DAY - 1000 });
  const is = { ...nothing, sounds: [e.identifier] };
  // (The node lists the newest first; either way it is the one that is there.)
  assert.deepEqual(joined([e], [now, old], []), is);
  assert.deepEqual(joined([e], [old, now], []), is);
  // Its document was read before the new sound was known.
  const learned = new Map([
    [
      keyOfRow(e),
      {
        at: stampOf(e),
        title: 'Some Show 5',
        file: { identifier: old.identifier, sound: true },
      },
    ],
  ]);
  assert.deepEqual(joined([e], [now, old], [], learned), is);
});

test('an episode that was given a video instead of its sound is that video', async () => {
  const e = episode('Some Show 5', T, { updated: T + 30 * DAY });
  const old = soundOf(e, { size: 32 });
  const now = video('Some Show 5', T + 30 * DAY - 1000);
  assert.deepEqual(joined([e], [old], [now]), {
    ...nothing,
    videos: [[e.identifier, now.identifier]],
  });
  // Its videos are looked for, too.
  const node = nodeOf({ episodes: [e], sounds: [old], videos: [now] });
  let shown;
  await subwireItems(node.ask).refresh((x) => {
    shown = x;
  });
  assert.deepEqual(idsOf(shown), [now.identifier]);
});

test('an episode that was given another video is not taken for the deleted one', async () => {
  const e = episode('Some Show 5', T, { updated: T + 30 * DAY });
  const old = video('Some Show 5', T - 1000, { size: 32 });
  const now = video('IMG 0042', T + 30 * DAY - 1000);
  assert.deepEqual(joined([e], [], [old, now]), {
    ...nothing,
    unsure: [e.identifier],
  });
  const file = { identifier: now.identifier, sound: false };
  const node = nodeOf({
    episodes: [e],
    videos: [old, now],
    docs: { [e.identifier]: { title: 'Some Show 5', file } },
  });
  let shown;
  await subwireItems(node.ask).refresh((x) => {
    shown = x;
  });
  assert.deepEqual(idsOf(shown), [now.identifier]);
});

test('two episodes are never the same video', () => {
  const a = episode('Part one', T);
  const b = episode('Part two', T + 10_000);
  const v = video('Both parts', T - 1000);
  assert.deepEqual(joined([a, b], [], [v]), {
    ...nothing,
    unsure: [a.identifier, b.identifier],
  });
  // One of the documents was read: the other one is still to be.
  const learned = new Map([
    [
      keyOfRow(b),
      {
        at: stampOf(b),
        title: '',
        file: { identifier: v.identifier, sound: false },
      },
    ],
  ]);
  assert.deepEqual(joined([a, b], [], [v], learned), {
    ...nothing,
    videos: [[b.identifier, v.identifier]],
    unsure: [a.identifier],
  });
});

test('what a document said counts more, until the episode is published again', () => {
  const e = episode('Some Show', T);
  const near = video('Some Show', T - 1000);
  const far = video('Another', T - 40 * DAY);
  const said = (file) =>
    new Map([[keyOfRow(e), { at: T, title: 'Some Show', file }]]);
  const is = (identifier) => said({ identifier, sound: false });
  assert.deepEqual(joined([e], [], [near, far], is(far.identifier)).videos, [
    [e.identifier, far.identifier],
  ]);
  assert.deepEqual(joined([e], [], [near], is('elsewhere')).missing, [
    'elsewhere',
  ]);
  assert.deepEqual(joined([e], [], [near], said(null)), nothing);
  const again = { ...e, updated: T + DAY };
  assert.deepEqual(joined([again], [], [near], said(null)).videos, [
    [e.identifier, near.identifier],
  ]);
});

test('a sound without a title waits for its document', () => {
  const e = episode('', T);
  assert.deepEqual(joined([e], [soundOf(e)], []).unsure, [e.identifier]);
  const learned = new Map([
    [
      keyOfRow(e),
      { at: T, title: 'Its title', file: { identifier: 'x', sound: true } },
    ],
  ]);
  const { sounds } = joinEpisodes([e], [soundOf(e)], [], learned);
  assert.equal(sounds[0].metadata.title, 'Its title');
});

test('one search for the videos of a week, the latest first', () => {
  const windows = windowsOf([
    episode('a', T),
    episode('b', T + 2 * DAY),
    episode('c', T + 5 * DAY, { name: 'publisher' }),
    episode('d', T + 60 * DAY, { updated: T + 90 * DAY }),
    episode('e', T + 61 * DAY, { name: 'Another' }),
  ]);
  assert.deepEqual(
    windows.map((w) => [w.name, w.after, w.before]),
    [
      ['Publisher', T + 90 * DAY - 10 * MINUTE, T + 90 * DAY + 10 * MINUTE],
      ['Another', T + 61 * DAY - 10 * MINUTE, T + 61 * DAY + 10 * MINUTE],
      ['Publisher', T + 60 * DAY - 10 * MINUTE, T + 60 * DAY + 10 * MINUTE],
      ['Publisher', T - 10 * MINUTE, T + 5 * DAY + 10 * MINUTE],
    ]
  );
});

test('the searches do not grow with the number of episodes', () => {
  for (const [publishers, every] of [
    [1, 14],
    [20, 14],
    [20, 8],
  ]) {
    const all = [];
    for (let p = 0; p < publishers; p++)
      for (let t = 0; t < 365; t += every)
        all.push(episode('a', T + t * DAY, { name: `Publisher ${p}` }));
    const windows = windowsOf(all);
    assert.ok(windows.length <= publishers * 4, `${windows.length}`);
    // Each episode is still in one of them.
    for (const e of all)
      assert.ok(
        windows.some(
          (w) =>
            w.name === e.name && e.created > w.after && e.created < w.before
        )
      );
  }
  // The longest pauses are the ones that are left out.
  const times = [0, 10, 20, 30, 40, 90, 200, 210, 400];
  assert.deepEqual(
    windowsOf(times.map((t) => episode('a', T + t * DAY))).map((w) => [
      Math.round((w.after - T) / DAY + 1),
      Math.round((w.before - T) / DAY + 1),
    ]),
    [
      [401, 401],
      [201, 211],
      [91, 91],
      [1, 41],
    ]
  );
});

// ------------------------------------------------------------ asking the node

const item = (row, e) => ({
  v: {
    name: row.name,
    metadataId: row.identifier,
    title: row.metadata?.title ?? '',
    created: row.created,
    size: row.size,
    category: null,
    source: 'subwire',
    sourceId: e.identifier,
  },
  about: '',
});
function nodeOf({ episodes = [], sounds = [], videos = [], docs = {} }) {
  const asked = [];
  let kept;
  const fails = new Set();
  const answer = async (what, rows) => {
    asked.push(what);
    if (fails.has(what.split(' ')[0])) throw new Error('No answer');
    return rows;
  };
  return {
    asked,
    fails,
    kept: () => kept,
    data: { episodes, sounds, videos, docs },
    ask: {
      episodes: (after = 0) =>
        answer(
          `episodes ${after}`,
          episodes.filter((e) => e.created > after)
        ),
      sounds: () => answer('sounds', sounds),
      videos: (at) =>
        answer(
          `videos ${at.identifier ?? ''}`,
          videos.filter(
            (v) =>
              v.name === at.name &&
              (at.identifier
                ? v.identifier === at.identifier
                : v.created > at.after && v.created < at.before)
          )
        ),
      read: (e) => answer(`read ${e.identifier}`, docs[e.identifier] ?? null),
      kept: async () => kept,
      keep: (what) => {
        kept = structuredClone(what);
      },
      item,
    },
  };
}
const idsOf = (items) => items.map((x) => x.v.metadataId);

test('the items: videos and sounds, and the unsure ones once they are read', async () => {
  const [a, b, c] = ['One', 'Two', 'Three'].map((t, i) =>
    episode(`Some Show ${t}`, T + i * DAY)
  );
  const va = video('Some Show One', T - 1000);
  const vc = video('Take 7', T + 2 * DAY - 5 * MINUTE);
  const node = nodeOf({
    episodes: [a, b, c],
    sounds: [soundOf(b)],
    videos: [va, vc],
    docs: {
      [c.identifier]: {
        title: 'Some Show Three',
        file: { identifier: vc.identifier, sound: false },
      },
    },
  });
  const shown = [];
  assert.equal(
    await subwireItems(node.ask).refresh((x) => shown.push(x)),
    true
  );
  assert.equal(shown.length, 2);
  // Never a guess: the third one is not there until it is known.
  assert.deepEqual(idsOf(shown[0]), [va.identifier, b.identifier]);
  const all = [va.identifier, vc.identifier, b.identifier];
  assert.deepEqual(idsOf(shown[1]), all);
  assert.equal(shown[1][0], shown[0][0]);
  assert.equal(shown[1][0].v.sourceId, a.identifier);
  const reads = () => node.asked.filter((x) => x.startsWith('read'));
  assert.deepEqual(reads(), [`read ${c.identifier}`]);

  // The next visit shows them before the node was asked, and reads no document again.
  node.asked.length = 0;
  let answer;
  const first = new Promise((ok) => {
    answer = ok;
  });
  const next = [];
  const done = subwireItems(node.ask).refresh((x) => next.push(x), first);
  await new Promise((ok) => setTimeout(ok, 5));
  assert.deepEqual(node.asked, []);
  assert.deepEqual(idsOf(next[0]), all);
  answer();
  await done;
  assert.deepEqual(idsOf(next.at(-1)), all);
  assert.equal(next.at(-1)[0], next[0][0]);
  assert.deepEqual(reads(), []);
});

test('what was kept goes when it was deleted, hidden by the node, or changed', async () => {
  const [a, b, c, d] = ['One', 'Two', 'Three', 'Four'].map((t, i) =>
    episode(`Some Show ${t}`, T + i * DAY)
  );
  const videos = [a, b, c, d].map((e) =>
    video(e.metadata.title, e.created - 1000)
  );
  const node = nodeOf({ episodes: [a, b, c, d], videos });
  let shown;
  const show = (x) => {
    shown = x;
  };
  await subwireItems(node.ask).refresh(show);
  assert.equal(shown.length, 4);
  const later = nodeOf({
    episodes: [a, { ...b, size: 32, updated: T + 9 * DAY }, d],
    videos: [
      { ...videos[0], size: 32, updated: T + 9 * DAY },
      ...videos.slice(1, 3),
      {
        ...videos[3],
        updated: T + 9 * DAY,
        metadata: { title: 'Some Show Four, again' },
      },
    ],
  });
  later.ask.kept = async () => node.kept();
  await subwireItems(later.ask).refresh(show);
  assert.deepEqual(
    shown.map((x) => x.v.title),
    ['Some Show Four, again']
  );
  // The node does not answer at all: what was kept stays.
  const away = nodeOf({});
  away.ask.kept = async () => node.kept();
  away.fails.add('episodes');
  shown = null;
  await assert.rejects(subwireItems(away.ask).refresh(show));
  assert.equal(shown.length, 4);
});

test('later only what came since is asked for, and items stay the same', async () => {
  const a = episode('Some Show One', T);
  const va = video('Some Show One', T - 1000);
  const node = nodeOf({ episodes: [a], videos: [va] });
  const items = subwireItems(node.ask);
  const shown = [];
  await items.refresh((x) => shown.push(x));
  node.asked.length = 0;
  await items.refresh((x) => shown.push(x));
  assert.deepEqual(node.asked, [`episodes ${T - 2 * DAY}`, 'sounds']);
  assert.equal(shown.at(-1)[0], shown[0][0]);
  const b = episode('Some Show Two', T + DAY);
  node.data.episodes.push(b);
  node.data.videos.push(video('Some Show Two', T + DAY - 1000));
  await items.refresh((x) => shown.push(x));
  assert.equal(shown.at(-1).length, 2);
});

test('a node that does not answer is asked again', async () => {
  const a = episode('Some Show One', T);
  const b = episode('Some Show Two', T + 30 * DAY);
  const node = nodeOf({
    episodes: [a, b],
    sounds: [soundOf(b)],
    videos: [video('Some Show One', T - 1000)],
  });
  const items = subwireItems(node.ask);
  node.fails.add('episodes');
  await assert.rejects(items.refresh(() => assert.fail()));
  node.fails.clear();
  node.fails.add('videos');
  let shown = null;
  const show = (x) => {
    shown = x;
  };
  // What is known shows, and the episode without an answer is not read for that.
  assert.equal(await items.refresh(show), false);
  assert.deepEqual(idsOf(shown), [b.identifier]);
  assert.ok(!node.asked.some((x) => x.startsWith('read')));
  node.fails.clear();
  assert.equal(await items.refresh(show), true);
  assert.equal(shown.length, 2);
});

test('the document that a page read puts a wrong guess right', async () => {
  const a = episode('Some Show One', T);
  const guess = video('Some Show One', T - 1000);
  const right = video('Another take', T - 8 * MINUTE);
  const node = nodeOf({ episodes: [a], videos: [guess, right] });
  const items = subwireItems(node.ask);
  let shown = null;
  const show = (x) => {
    shown = x;
  };
  await items.refresh(show);
  assert.deepEqual(idsOf(shown), [guess.identifier]);
  const said = (v) => ({
    title: '',
    file: { identifier: v.identifier, sound: false },
  });
  items.learn(a, said(right), show);
  assert.deepEqual(idsOf(shown), [right.identifier]);
  assert.equal(node.kept().learned.length, 1);
  shown = null;
  items.learn(a, said(right), show);
  assert.equal(shown, null);
});

test('a document that has nothing to play is read once', async () => {
  const media = [{ ...document().media[0], identifier: 'another-kind' }];
  for (const doc of [
    document({ media }),
    document({ media: [] }),
    document({ groupId: 12 }),
    null,
  ]) {
    const e = episode('Some talk', T);
    const node = nodeOf({
      episodes: [e],
      docs: { [e.identifier]: saidIn(readSubwireEpisode(doc, 'Publisher')) },
    });
    const shown = [];
    for (let visit = 0; visit < 3; visit++)
      await subwireItems(node.ask).refresh((x) => shown.push(x));
    const reads = node.asked.filter((x) => x.startsWith('read'));
    assert.equal(reads.length, 1);
    assert.deepEqual(shown.at(-1), []);
  }
  assert.deepEqual(saidIn(readSubwireEpisode(document(), 'Publisher')), {
    title: 'Some Show Episode 4',
    file: { identifier: 'qtube_vid_some_1_metadata', sound: false },
  });
  // One that did not come is asked for again.
  const e = episode('Some talk', T);
  const node = nodeOf({ episodes: [e] });
  for (let visit = 0; visit < 3; visit++)
    await subwireItems(node.ask).refresh(() => {});
  assert.equal(node.asked.filter((x) => x.startsWith('read')).length, 3);
});

test('a visit looks again for some of the videos, the next one for others', async () => {
  const episodes = [];
  for (let p = 0; p < 20; p++)
    for (let i = 0; i < 3; i++)
      episodes.push(
        episode(`Talk ${p} number ${i}`, T + i * 30 * DAY + p * MINUTE, {
          name: `Publisher ${p}`,
        })
      );
  const videos = episodes.map((e) =>
    video(e.metadata.title, e.created - 1000, { name: e.name })
  );
  const node = nodeOf({ episodes, videos });
  const names = new Set();
  let shown;
  const visit = async () => {
    node.asked.length = 0;
    const ask = {
      ...node.ask,
      videos: (at) => {
        names.add(at.name);
        return node.ask.videos(at);
      },
    };
    await subwireItems(ask).refresh((x) => {
      shown = x;
    });
    return node.asked.filter((x) => x.startsWith('videos')).length;
  };
  assert.equal(await visit(), 60);
  assert.equal(shown.length, 60);
  names.clear();
  for (let i = 0; i < 3; i++) {
    assert.ok((await visit()) <= 24);
    assert.equal(shown.length, 60);
  }
  assert.equal(names.size, 20);
  // One that was deleted alone goes, at the latest when all of them had their turn.
  const [one] = videos;
  node.data.videos[0] = { ...one, size: 32, updated: T + 100 * DAY };
  for (let i = 0; i < 3; i++) await visit();
  assert.equal(shown.length, 59);
  // Few of them are all looked for each time.
  const few = nodeOf({ episodes: episodes.slice(0, 9), videos });
  await subwireItems(few.ask).refresh(() => {});
  few.asked.length = 0;
  await subwireItems(few.ask).refresh(() => {});
  assert.equal(few.asked.filter((x) => x.startsWith('videos')).length, 9);
});

test('a deleted video is remembered: no document is read for it', async () => {
  const e = episode('Some Show', T);
  const node = nodeOf({
    episodes: [e],
    videos: [video('Some Show', T - 1000, { size: 32 })],
  });
  for (let visit = 0; visit < 2; visit++)
    await subwireItems(node.ask).refresh((x) => assert.deepEqual(x, []));
  assert.ok(!node.asked.some((x) => x.startsWith('read')));
  assert.equal(node.kept().videos.length, 1);
});

test('no page waits long for them', async () => {
  const wait = { wait: 20, again: 30, tries: 3 };
  const run = async (ask) => {
    const start = performance.now();
    let late = null;
    let asks = 0;
    await askUntilWhole(
      () => ask(++asks),
      Promise.resolve(),
      () => {
        late ??= performance.now() - start;
      },
      wait
    );
    const all = performance.now() - start;
    await new Promise((ok) => setTimeout(ok, 40));
    return { late, asks, all };
  };
  // The node does not answer: known at once, and it is asked again.
  const failed = await run(async () => {
    throw new Error('No answer');
  });
  assert.equal(failed.asks, 3);
  assert.ok(failed.late < 15, `${failed.late}`);
  assert.equal((await run(async () => false)).asks, 3);
  assert.equal((await run(async (n) => n === 2)).asks, 2);
  // It takes long: nobody waits for the answer.
  const slow = await run(
    () => new Promise((ok) => setTimeout(() => ok(true), 120))
  );
  assert.equal(slow.asks, 1);
  assert.ok(slow.late >= 15 && slow.late < 100, `${slow.late}`);
  assert.ok(slow.all > 100);
});

// ------------------------------------------------------------ its title there

test('a title that is only what the file is called', () => {
  for (const file of [
    '2026-09-12 13-08-45',
    '20260530_133644',
    'Downloader_Media_a1B2-c3_001_1080p',
    'some-talk.mp4',
    'VID 0042',
    'IMG_1234',
    'Screen Recording 2026-01-02 at 10.11.12',
  ])
    assert.equal(isFileName(file), true, file);
  for (const title of [
    'Some Show 5',
    'Episode 12',
    'What happened in 2026',
    'Разговор о погоде',
    'Untitled',
    'Boat-news',
  ])
    assert.equal(isFileName(title), false, title);
});

test('the title and the line of SubWire are kept beside those of the video', () => {
  const v = { title: 'Some Show 3 - What it is about', metadataId: 'v' };
  const of = (title, description) =>
    besideTitle(v, episode('', T, { metadata: { title, description } }));
  assert.deepEqual(of('Some Show 3: “What it is about”'), {});
  assert.deepEqual(of('Another name', ' In one line '), {
    sourceTitle: 'Another name',
    sourceAbout: 'In one line',
  });
  assert.deepEqual(of(undefined, undefined), {});
  // A sound has only the one.
  const e = episode('One', T, { metadata: { title: 'One', description: 'x' } });
  assert.deepEqual(
    besideTitle({ title: 'One', metadataId: e.identifier }, e),
    {}
  );
});

test('an episode is found by its title in SubWire, too', () => {
  const as = (title, more) => from(listed(title, T), 'e1', more);
  const file = as('2026-09-12 13-08-45', {
    sourceTitle: 'Interview with Ann Example',
    sourceAbout: 'About the weather',
  });
  const talk = as('A talk about boats', { sourceTitle: 'Harbour evening' });
  const found = (row, words) =>
    searchEpisodes(readPodcasts([row]), words).length;
  for (const words of ['ann example', '13-08-45', 'weather'])
    assert.equal(found(file, words), 1, words);
  for (const words of ['about boats', 'harbour evening'])
    assert.equal(found(talk, words), 1, words);
  assert.equal(found(talk, 'mountain'), 0);

  // Instead of what the file is called, its title stands in Podcasts, and says who is asked.
  const [e] = readPodcasts([file]).episodes;
  assert.equal(e.title, 'Interview with Ann Example');
  assert.equal(e.guest, 'Ann Example');
  assert.equal(otherTitle(file.v), null);
  assert.equal(aboutIn(file), 'About the weather');
  // The whole title of the video does not change that; the whole one of SubWire does.
  assert.equal(withTitle(e, '2026-09-12 13-08-45 whole'), e);
  assert.equal(
    withTitle(e, 'x', 'Interview with Ann Example, on boats').title,
    'Interview with Ann Example, on boats'
  );
  assert.equal(wholeTitle(file.v, 'x'), 'Interview with Ann Example');
  // The video keeps its own title: Home and the others show the same item.
  assert.equal(file.v.title, '2026-09-12 13-08-45');

  // One with a title of its own has that one everywhere, and the other one is told beside it.
  const [t] = readPodcasts([talk]).episodes;
  assert.equal(t.title, 'A talk about boats');
  assert.equal(titleIn(talk.v), 'A talk about boats');
  assert.equal(otherTitle(talk.v), 'Harbour evening');
  assert.equal(
    withTitle(t, 'A talk about boats and nets', 'x').title.length,
    27
  );
});

// ------------------------------------------------------------ comments on one

test('a comment under a sound opens here, one under a video of SubWire in Torq', () => {
  const e = episode('One', T, { name: 'Some Publisher' });
  const subject = `DOCUMENT:some publisher\n${e.identifier}`;
  assert.deepEqual(notes.subwireSubject(subject), {
    name: 'some publisher',
    identifier: e.identifier,
  });
  assert.equal(
    notes.subwireSubject('DOCUMENT:some publisher\nqtube_vid_x_metadata'),
    null
  );
  assert.equal(notes.subwireSubject('name:some publisher'), null);
  // Which of them it is, its sound file says.
  const its = { name: 'some publisher', identifier: e.identifier };
  assert.equal(isOnlySound(its, [soundOf(e)]), true);
  assert.equal(isOnlySound(its, [soundOf(e, { size: 32 })]), false);
  assert.equal(isOnlySound(its, [soundOf(episode('Two', T))]), false);
  assert.equal(isOnlySound(its, [soundOf({ ...e, name: 'Another' })]), false);

  const target = notes.subjectTarget(subject, e);
  assert.equal(target.type, 'video');
  const note = { who: 'Somebody', to: 'me', on: target };
  assert.equal(
    notes.noteLine({ kind: 'mention', notes: [note] }, false).text,
    '<b>{name}</b> mentioned you in a comment on an episode'
  );
  const mine = (name) => name.toLowerCase() === 'some publisher';
  const reply = { kind: 'reply', to: 'me' };
  const here = notes.withSubject(reply, { subject, target }, mine);
  assert.deepEqual(here, { ...reply, on: target });
  assert.equal(notes.opensIn({ ...here, focus: 'tqc1-x' }), 'here');
  const comment = { kind: 'comment', to: 'Some Publisher' };
  assert.deepEqual(
    notes.withSubject(comment, { subject, target }, mine).on,
    target
  );
  assert.equal(
    notes.withSubject(comment, { subject, target }, () => false),
    'skip'
  );
  const there = notes.withSubject(reply, { subject, target: null }, mine);
  assert.deepEqual(there, { ...reply, on: null });
  assert.equal(notes.opensIn({ ...there, focus: 'tqc1-x' }), 'torq');
});

// ------------------------------------------------------------ among the podcasts

const listed = (title, created, more = {}) => ({
  v: {
    name: 'Publisher',
    title,
    metadataId: `${title}_metadata`,
    created,
    category: 9,
    ...more,
  },
  about: '',
});
const from = (row, sourceId, more = {}) => ({
  ...row,
  v: { ...row.v, source: 'subwire', sourceId, ...more },
});

test('a video of both is one item, and says so', () => {
  const [a, b] = [listed('a', 1), listed('b', 3)];
  const only = from(listed('c', 2), 'e2');
  const of = new Map([
    ['publisher/a_metadata', from(a, 'e1')],
    ['publisher/c_metadata', only],
  ]);
  const rows = withJoined([b, a], of);
  assert.deepEqual(
    rows.map((r) => [r.v.title, r.v.sourceId]),
    [
      ['b', undefined],
      ['c', 'e2'],
      ['a', 'e1'],
    ]
  );
  assert.equal(rows[0], b);
  assert.equal(a.v.source, undefined);
  assert.equal(withJoined([b, a], of)[2], rows[2]);
  // Its title there comes with it.
  of.set('publisher/a_metadata', from(a, 'e1', { sourceTitle: 'Its title' }));
  assert.equal(withJoined([b, a], of)[2].v.sourceTitle, 'Its title');
  assert.equal(withJoined([b, a], of)[2], withJoined([b, a], of)[2]);
  assert.equal(withJoined([b, a], of, () => false).length, 2);
});

test('they join the podcasts without being newer ones', async () => {
  const mine = [listed('Some Podcast #1', T), listed('Some Podcast #2', T + 5)];
  const rows = podcastRows(async () => ({
    rows: mine,
    last: T,
    more: false,
  }));
  const first = await rows.newest();
  assert.equal(first.joined, null);
  const extra = from(listed('A talk', T + 9), 'e1');
  assert.equal(rows.join([extra]), true);
  const now = rows.now();
  assert.equal(now.fresh, first.fresh);
  assert.deepEqual(
    now.rows.map((r) => r.v.title),
    ['A talk', 'Some Podcast #2', 'Some Podcast #1']
  );
  assert.ok(now.rows.includes(mine[0]));
  // The same again changes nothing, nor do the rows of the node.
  assert.equal(rows.join([extra]), false);
  await rows.newest();
  assert.equal(rows.now(), now);
  assert.equal(rows.join([]), true);
  assert.equal(rows.now().rows.length, 2);
  // None at all is an answer, too.
  const other = podcastRows(async () => ({ rows: mine, last: T, more: false }));
  const before = await other.newest();
  assert.equal(other.join([]), true);
  assert.equal(other.now().joined.size, 0);
  assert.equal(other.now().rows, before.rows);
  assert.equal(other.join([]), false);
});

test('an episode of SubWire is one here, whatever its video is filed as', () => {
  const song = listed('Something to hear', 1, { category: 3 });
  assert.equal(readPodcasts([song]).episodes.length, 0);
  const { episodes } = readPodcasts([from(song, 'e1')]);
  assert.equal(episodes.length, 1);
  assert.equal(episodes[0].interview, false);
  const talk = from(listed('Interview with Ann Example', 2), 'e2');
  assert.equal(readPodcasts([talk]).episodes[0].interview, true);
});
