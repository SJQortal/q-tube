// Podcasts: which videos are podcasts and interviews, their titles, shows, topics and addresses
// (src/qt/lib/podcasts/).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-podcasts.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  partKeyOf,
  readPodcasts,
  readSome,
  showKeyOf,
  wholeShow,
  withTitle,
} from '../src/qt/lib/podcasts/episodes.ts';
import {
  aboutLine,
  aboutText,
  around,
  goesOn,
  isAbout,
  listedShows,
  sameShows,
  searchEpisodes,
  searchShows,
  topicCounts,
  topicName,
  topicsOf,
  TOPICS,
  variedOf,
} from '../src/qt/lib/podcasts/library.ts';
import { videoKeyOf } from '../src/qt/lib/music/videoQueue.ts';
import {
  isPodcastPath,
  podcastPageOf,
  podcastsPath,
  podcastVideoPath,
  showPath,
  showsPath,
} from '../src/qt/lib/podcasts/paths.ts';
import { PODCAST_SEARCHES } from '../src/qt/lib/podcasts/searches.ts';
import { splitEpisodeTitle } from '../src/qt/lib/podcasts/title.ts';

let at = 0;
/** A video as the node lists it; each one is newer than the one before. */
const video = (title, { name = 'Publisher', about = '', ...filed } = {}) => {
  at += 1;
  return {
    v: {
      name,
      title,
      metadataId: `v${at}_metadata`,
      created: at,
      category: 9,
      ...filed,
    },
    about,
  };
};
const titlesOf = (episodes) => episodes.map((e) => e.row.v.title);
const isPodcast = (title, more) =>
  readPodcasts([video(title, more)]).episodes.length === 1;

// ------------------------------------------------------------ titles

const titles = [
  // title, show, number, guest, the rest
  [
    'Some Show #12: What it is about',
    'Some Show',
    '12',
    null,
    'What it is about',
  ],
  [
    'Some Show Ep. 007 - What it is about',
    'Some Show',
    '7',
    null,
    'What it is about',
  ],
  [
    'Some Show | Episode 3456a - Something',
    'Some Show',
    '3456a',
    null,
    'Something',
  ],
  [
    'Some Show EP 122 | Maria Known: Something',
    'Some Show',
    '122',
    'Maria Known',
    'Maria Known: Something',
  ],
  [
    'Some Show #331 - Peter Known',
    'Some Show',
    '331',
    'Peter Known',
    'Peter Known',
  ],
  [
    'Some Show | Dr. Ann Known: Something',
    'Some Show',
    null,
    'Dr. Ann Known',
    'Dr. Ann Known: Something',
  ],
  ['Some Podcast 7 - Something', 'Some Podcast', '7', null, 'Something'],
  [
    'Something to hear with Ann Known',
    null,
    null,
    'Ann Known',
    'Something to hear with Ann Known',
  ],
  ['Something without a show', null, null, null, 'Something without a show'],
];
for (const [text, show, number, guest, title] of titles)
  test(`the title “${text}”`, () => {
    const t = splitEpisodeTitle(text);
    assert.deepEqual(
      { show: t.show, number: t.number, guest: t.guest, title: t.title },
      { show, number, guest, title }
    );
  });

test('a guest whose name may be cut off is not named, one in a whole title is', () => {
  const text = 'Something long that somebody talks about with Ann Known';
  assert.equal(splitEpisodeTitle(text).guest, null);
  assert.equal(splitEpisodeTitle(text).named, true);
  assert.equal(splitEpisodeTitle(text, true).guest, 'Ann Known');
});

test('words that are no names are no guest', () => {
  for (const text of [
    'Something with Free Energy',
    'Breaking News: something happened',
    'World War Three: what comes next',
  ])
    assert.equal(splitEpisodeTitle(text).guest, null, text);
});

// ------------------------------------------------------------ what is one

test('a video filed as a podcast or an interview is one, whatever its title says', () => {
  assert.ok(isPodcast('Something', { category: 5, genres: [506] }));
  const { episodes } = readPodcasts([
    video('Something', { category: 5, genres: [507] }),
  ]);
  assert.equal(episodes[0].interview, true);
});

test('what says of itself that it is one', () => {
  for (const [title, about] of [
    ['Some Known Podcast #12'],
    ['The Some Show Podcast | Something'],
    ['Interview with Ann Known'],
    [
      'Something',
      'In this episode of the Some Show podcast we talk about something.',
    ],
    ['Something', 'This podcast is about something.'],
  ])
    assert.ok(isPodcast(title, { about }), `${title} / ${about}`);
});

test('what only mentions one is none', () => {
  for (const [title, about, more] of [
    ['Something happened today'],
    ['Something', 'Listen: https://example.com/some-podcast-episode'],
    ['Somebody reacts to the interview'],
    ['How to start: podcasts are fun'],
    ['Some Podcast (official trailer)'],
    ['Clip from Some Podcast #12'],
    ['Some Podcast', '', { category: 3 }],
    ['Interview with Somebody Known', '', { category: 1 }],
    ['Some Series Episode 3', '', { category: 2 }],
  ])
    assert.ok(!isPodcast(title, { about, ...more }), `${title} / ${about}`);
});

test('a numbered show is known by its numbers, a short series is none', () => {
  const show = [101, 102, 103].map((n) => video(`Some Show #${n} - Something`));
  assert.equal(readPodcasts(show).episodes.length, 3);
  const series = [1, 2, 3].map((n) => video(`Some Story #${n} - Something`));
  assert.equal(readPodcasts(series).episodes.length, 0);
});

test('a show with many guests is one of interviews', () => {
  const guests = [
    'Ann Known',
    'Ben Known',
    'Cleo Known',
    'Dan Known',
    'Eva Known',
    'Finn Known',
  ];
  const { episodes, shows } = readPodcasts(
    guests.map((g) => video(`Some Show | ${g}: Something`))
  );
  assert.equal(episodes.length, 6);
  assert.ok(episodes.every((e) => e.interview));
  assert.deepEqual(
    shows.map((s) => s.title),
    ['Some Show']
  );
});

test('the channel of a podcast: all of its videos but the trailers', () => {
  const name = 'Some Known Podcast';
  const { episodes, shows } = readPodcasts([
    video('Something', { name }),
    video('Something else', { name }),
    video('Something (trailer)', { name }),
    video('Another thing', { name: 'Somebody' }),
  ]);
  assert.deepEqual(titlesOf(episodes), ['Something else', 'Something']);
  assert.equal(shows.length, 1);
  assert.equal(shows[0].title, name);
  assert.equal(shows[0].named, true);
});

test('titles are read a little at a time', () => {
  const rows = Array.from({ length: 60 }, (_, i) => video(`Some Show #${i}`));
  let i = 0;
  let steps = 0;
  while (i < rows.length) {
    i = readSome(rows, i, 0.0001);
    steps += 1;
    assert.ok(steps < 100);
  }
  assert.equal(i, 60);
  assert.equal(readSome(rows, 60, 5), 60);
});

// ------------------------------------------------------------ shows

const mixedChannel = () =>
  [1, 2, 3, 4].flatMap((n) => [
    video(`First Show #${100 + n} | Something`, { name: 'Mirror' }),
    video(`Second Show Ep. ${200 + n} - Something`, { name: 'Mirror' }),
  ]);

test('a channel with several shows has each of them', () => {
  const { shows } = readPodcasts(mixedChannel());
  assert.deepEqual(shows.map((s) => [s.title, s.episodes.length]).sort(), [
    ['First Show', 4],
    ['Second Show', 4],
  ]);
  assert.ok(shows.every((s) => s.named && s.channel === 'Mirror'));
  assert.equal(partKeyOf('The First Show'), partKeyOf('first show'));
  assert.equal(showKeyOf('Mirror', 'first show'), 'mirror/first show');
});

test('a show with all of its episodes', () => {
  const rows = mixedChannel();
  const part = partKeyOf('First Show');
  const known = readPodcasts(rows).shows.find((s) => s.part === part);
  const older = { ...video('First Show #12 | Something'), about: '' };
  older.v = { ...older.v, name: 'Mirror', created: 0.5 };
  const whole = wholeShow([...rows, older], 'Mirror', part, known);
  assert.equal(whole.title, 'First Show');
  assert.equal(whole.episodes.length, 5);
  assert.equal(whole.episodes.at(-1).number, '12');
  // Also when the list of podcasts does not have it (yet).
  assert.equal(wholeShow(rows, 'Mirror', part, null).episodes.length, 4);
  assert.equal(wholeShow([], 'Mirror', part, null), null);
  assert.equal(wholeShow([], 'Mirror', part, known), known);
});

test('the whole title of an episode', () => {
  const rows = [101, 102, 103].map((n) =>
    video(`Some Show #${n} - Something that goes on for lon`)
  );
  const [e] = readPodcasts(rows).episodes;
  const full =
    'Some Show #103 - Something that goes on for long with Ann Known';
  assert.deepEqual(
    [withTitle(e, full)].map(({ title, number, guest }) => ({
      title,
      number,
      guest,
    })),
    [
      {
        title: 'Something that goes on for long with Ann Known',
        number: '103',
        guest: 'Ann Known',
      },
    ]
  );
  assert.equal(withTitle(e, null), e);
  assert.equal(withTitle(e, e.row.v.title), e);
});

test('the shows in a list: with some episodes, once each', () => {
  const of = (name, n) =>
    Array.from({ length: n }, (_, i) =>
      video(`Some Show #${100 + i} - Something`, { name })
    );
  const { shows } = readPodcasts([
    ...of('Publisher', 5),
    ...of('Mirror', 3),
    video('Other Podcast | Something', { name: 'Somebody' }),
  ]);
  const listed = listedShows(shows);
  assert.deepEqual(
    listed.map((s) => [s.title, s.channel]),
    [['Some Show', 'Publisher']]
  );
  assert.deepEqual(
    sameShows(shows, listed[0]).map((s) => s.channel),
    ['Mirror']
  );
});

// ------------------------------------------------------------ topics, search and rows

test('topics: one name for what was one category before', () => {
  assert.equal(new Set(TOPICS).size, TOPICS.length);
  assert.ok(TOPICS.includes(9) && !TOPICS.includes(901));
  assert.deepEqual(topicsOf({ category: 9 }), [9]);
  assert.ok(topicsOf({ category: 9, genres: [902] }).includes(9));
  for (const t of TOPICS) assert.ok(topicName(t), String(t));
});

const library = () =>
  readPodcasts([
    video('Some Podcast #11 - The sea', { category: 7, name: 'Publisher' }),
    video('Some Podcast #12 - Ann Known', {
      category: 7,
      name: 'Publisher',
      about: 'About boats. https://example.com/hidden',
    }),
    video('Some Podcast #13 - The sky', { category: 7, name: 'Publisher' }),
    video('Interview with Ben Known', { category: 9, name: 'Somebody' }),
  ]);

test('counts of the topics, the most first', () => {
  const lib = library();
  assert.deepEqual(topicCounts(lib.episodes), [
    { topic: 7, episodes: 3 },
    { topic: 9, episodes: 1 },
  ]);
  assert.equal(lib.episodes.filter((e) => isAbout(e, 'interviews')).length, 1);
});

test('found by title, guest, show, topic and description, not by a link', () => {
  const lib = library();
  const found = (words) => titlesOf(searchEpisodes(lib, words));
  assert.deepEqual(found('ann known'), ['Some Podcast #12 - Ann Known']);
  assert.deepEqual(found('boats'), ['Some Podcast #12 - Ann Known']);
  assert.equal(found('some podcast').length, 3);
  assert.equal(found(topicName(9)).length, 1);
  assert.deepEqual(found('hidden'), []);
  assert.equal(searchShows(lib.shows, 'publisher').length, 1);
  assert.equal(aboutText('A &amp; B <br> https://example.com/x  C'), 'A & B C');
  const long = 'Some words about something. '.repeat(6);
  assert.equal(aboutLine(`${long}And then the te`), `${long}And then the…`);
  assert.equal(aboutLine(long), long.trim());
  assert.equal(aboutLine('Short and without a dot'), 'Short and without a dot');
});

test('a row has the newest of many shows', () => {
  const lib = library();
  assert.deepEqual(titlesOf(variedOf(lib.episodes, 5)), [
    'Interview with Ben Known',
    'Some Podcast #13 - The sky',
  ]);
  assert.equal(variedOf(lib.episodes, 5, 2).length, 3);
  assert.equal(variedOf(lib.episodes, 1).length, 1);
});

test('an episode is found by its show, also when its show page was searched first', () => {
  const lib = library();
  const [show] = listedShows(lib.shows);
  assert.equal(
    searchEpisodes({ episodes: show.episodes, shows: [show] }, 'sea').length,
    1
  );
  assert.equal(searchEpisodes(lib, 'some podcast').length, 3);
});

test('a short list goes on with its show, then with others about the same, each once', () => {
  const show = [101, 102, 103, 104].map((n) =>
    video(`Some Show #${n} - Something`, { category: 7 })
  );
  const other = [201, 202, 203].map((n) =>
    video(`Other Show #${n} - Something`, { category: 7, name: 'Somebody' })
  );
  const far = [301, 302, 303].map((n) =>
    video(`Far Show #${n} - Something`, { category: 9, name: 'Mirror' })
  );
  const lib = readPodcasts([...show, ...other, ...far]);
  const of = (n) => lib.episodes.find((e) => e.number === n);
  const key = (e) => videoKeyOf(e.row.v);
  const here = of('102');
  const own = lib.shows.find((s) => s.key === here.show);
  const numbers = (after, topic = 7, s = own) =>
    goesOn(key(here), after, s, lib.episodes, topic).map((e) => e.number);
  assert.deepEqual(numbers([]), ['101', '104', '103', '203', '202']);
  assert.deepEqual(numbers([of('104'), of('203')]), [
    '101',
    '103',
    '202',
    '201',
  ]);
  assert.deepEqual(numbers([], null).slice(3).sort(), [
    '202',
    '203',
    '302',
    '303',
  ]);
  assert.deepEqual(numbers([], 7, null).length, 4);
  // A list that is long enough is left as it is.
  assert.deepEqual(numbers(Array.from({ length: 10 }, () => of('104'))), []);
});

test('the part of a long list around the one that is opened', () => {
  const list = Array.from({ length: 1000 }, (_, i) => i);
  const ends = (at) => [around(list, at, 100)[0], around(list, at, 100).at(-1)];
  assert.deepEqual(ends(0), [0, 99]);
  assert.deepEqual(ends(500), [450, 549]);
  assert.deepEqual(ends(999), [900, 999]);
  assert.deepEqual(ends(-1), [0, 99]);
  assert.equal(around(list, 5, 1000), list);
});

// ------------------------------------------------------------ addresses

test('the addresses of the pages', () => {
  for (const [path, page] of [
    ['/podcasts', { page: 'home' }],
    ['/podcasts/', { page: 'home' }],
    [podcastsPath(null), { page: 'all' }],
    [podcastsPath(9), { page: 'all', topic: 9 }],
    [
      podcastsPath('interviews', 'ann known'),
      { page: 'all', topic: 'interviews', query: 'ann known' },
    ],
    [podcastsPath(null, 'AC/DC 100%'), { page: 'all', query: 'AC DC 100%' }],
    [showsPath(), { page: 'shows' }],
    [showsPath('some'), { page: 'shows', query: 'some' }],
    [
      showPath({ channel: 'A/B & C', part: '' }),
      { page: 'show', channel: 'A/B & C', part: '' },
    ],
    [
      showPath({ channel: 'Mirror', part: 'first show' }),
      { page: 'show', channel: 'Mirror', part: 'first show' },
    ],
    [
      podcastVideoPath('A/B', 'qtube_vid_x_metadata'),
      { page: 'video', name: 'A/B', identifier: 'qtube_vid_x_metadata' },
    ],
  ])
    assert.deepEqual(podcastPageOf(path), page, path);
});

test('what is no page of Podcasts', () => {
  for (const path of [
    '/podcasts/other',
    '/podcasts/all/99999',
    '/podcasts/all/9/a/b',
    '/podcasts/show',
    '/podcasts/all/all/%',
    '/music',
  ])
    assert.equal(podcastPageOf(path), null, path);
  assert.ok(isPodcastPath('/podcasts/all'));
  assert.ok(!isPodcastPath('/podcastsother'));
});

// ------------------------------------------------------------ what the node is asked

test('the searches are few, each with a limit', () => {
  assert.ok(PODCAST_SEARCHES.length <= 6);
  for (const one of PODCAST_SEARCHES) {
    assert.ok(one.limit > 0 && one.limit <= 5000);
    assert.ok(one.query || one.title || one.keywords?.length);
  }
  const { keywords } = PODCAST_SEARCHES.find((s) => s.keywords && !s.title);
  assert.ok(keywords.includes('.506.') && keywords.includes('.507.'));
});
