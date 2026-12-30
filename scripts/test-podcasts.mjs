// Podcasts: which videos are podcasts and interviews, their titles, shows, topics and addresses
// (src/qt/lib/podcasts/).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-podcasts.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  partKeyOf,
  readingPodcasts,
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
  episodesWith,
  goesOn,
  heldOrder,
  heldRow,
  howMany,
  isAbout,
  listedShows,
  readTexts,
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
import { podcastRows } from '../src/qt/lib/podcasts/rows.ts';
import {
  isAskedFor,
  MORE_SEARCHES,
  PODCAST_SEARCHES,
  searchesFor,
} from '../src/qt/lib/podcasts/searches.ts';
import {
  guestKeyOf,
  guestsOf,
  plainName,
  shortName,
  splitEpisodeTitle,
} from '../src/qt/lib/podcasts/title.ts';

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
/** The first one a title may name. */
const named = (title, complete) =>
  splitEpisodeTitle(title, complete).guests[0]?.name ?? null;
/** The guests of these episodes, by the title of each. */
const guestsIn = (rows) =>
  new Map(readPodcasts(rows).episodes.map((e) => [e.row.v.title, e.guest]));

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
      {
        show: t.show,
        number: t.number,
        guest: t.guests[0]?.name ?? null,
        title: t.title,
      },
      { show, number, guest, title }
    );
  });

test('a guest whose name may be cut off is not named, one in a whole title is', () => {
  const text = 'Something long that somebody talks about with Ann Known';
  assert.equal(named(text), null);
  assert.equal(splitEpisodeTitle(text).named, true);
  assert.equal(named(text, true), 'Ann Known');
});

test('words that are no names are no guest', () => {
  for (const text of [
    'Something with Free Energy',
    'Breaking News: something happened',
    'World War Three: what comes next',
    "Somewhere's Endgame: what comes next",
    'Something with Clear Victory',
    'Making Sense: what comes next',
    'ABCD Memo: what it says',
    "Don't Panic: what comes next",
  ])
    assert.equal(named(text), null, text);
});

test('a guest who is named last', () => {
  assert.equal(
    named('Some Show | What it is about | Ann Known', true),
    'Ann Known'
  );
  // (It may be cut off there.)
  assert.equal(
    named('Some Show | What it is about, at some length | Ann Kno'),
    null
  );
});

test('the one that is interviewed is the guest, not another one in the title', () => {
  assert.equal(
    named('Ben Known: what he said | Interview with Ann Known', true),
    'Ann Known'
  );
  assert.equal(
    named('Somebody speaks with Ann Known about it', true),
    'Ann Known'
  );
});

test('a name that only stands there is a guest when something else says so', () => {
  const name = 'Some Talk Podcast';
  const one = (title, about) => video(title, { name, about });
  const guests = guestsIn([
    one('Fatty Liver: what it is'),
    one('Dora Known: what it is about', 'Today Dora Known talks about it.'),
    // Another one has the first name.
    one('Interview with Emil Known'),
    one('Emil Other: what it is about'),
    // Two titles have it.
    one('Greta Known: the sea'),
    one('Greta Known: the sky'),
  ]);
  assert.deepEqual(Object.fromEntries(guests), {
    'Fatty Liver: what it is': null,
    'Dora Known: what it is about': 'Dora Known',
    'Interview with Emil Known': 'Emil Known',
    'Emil Other: what it is about': 'Emil Other',
    'Greta Known: the sea': 'Greta Known',
    'Greta Known: the sky': 'Greta Known',
  });
});

test('the host in the name of the show is no guest', () => {
  const rows = [1, 2, 3, 4, 5, 6].map((n) =>
    video(`Some Show w/ Hanna Host | Ep. ${n}: Something`, {
      name: 'Some Show with Hanna Host',
    })
  );
  assert.ok(readPodcasts(rows).episodes.every((e) => e.guest === null));
});

test('one guest, however the name is written', () => {
  for (const name of [
    'Ann Known',
    'ANN KNOWN',
    'Dr. Ann Known',
    'Lt. Col. Ann B. Known',
    'Ann Known, PhD'.replace(',', ''),
    'Änn Known',
  ])
    assert.equal(guestKeyOf(name), 'ann known', name);
  assert.equal(plainName('Prof. Ann B. Known'), 'Ann Known');
  assert.equal(plainName('Dr. Known'), 'Known');
  assert.deepEqual(guestsOf('Ann Known & Ben Known'), [
    'Ann Known',
    'Ben Known',
  ]);
  const lib = readPodcasts([
    video('Interview with ANN KNOWN'),
    video('Interview with Dr. Ann Known'),
    video('Interview with Ann Known'),
    video('Interview with Ann Known: more'),
    video('Interview with Ann Known & Ben Known'),
    video('Interview with Ben Known'),
  ]);
  assert.deepEqual(
    lib.episodes.map((e) => e.guest),
    [
      'Ben Known',
      'Ann Known',
      'Ann Known',
      'Ann Known',
      'Ann Known',
      'Ann Known',
    ]
  );
  assert.equal(episodesWith(lib, 'Dr. ann known').length, 5);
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
    // A sign that people talk, and who the guest is.
    ['Ann Known: something', 'Somebody speaks with Ann Known about something.'],
    [
      'Ann Known: something',
      'The first part of the conversation with Ann Known.',
    ],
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
    ['Something', 'Check out the full episode here: https://example.com'],
    ['Something', 'Link to the full podcast here: https://example.com'],
    ['Something', 'Watch the full interview here: https://example.com'],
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
    guests.map((g) =>
      video(`Some Show | ${g}: Something`, { about: `Today ${g} is here.` })
    )
  );
  assert.equal(episodes.length, 6);
  assert.ok(episodes.every((e) => e.interview));
  assert.deepEqual(
    shows.map((s) => s.title),
    ['Some Show']
  );
});

test('a show that talks with guests now is one, whatever it did before', () => {
  const rows = [
    ...Array.from({ length: 200 }, (_, i) =>
      video(`Some Talk | Something about the ${i}th day`)
    ),
    ...['Ann', 'Ben', 'Cleo', 'Dan', 'Eva', 'Finn'].flatMap((n) => [
      video(`Some Talk | ${n} Known: Something`),
      video(`Some Talk | ${n} Other: Something`),
      video(`Some Talk | ${n} Third: Something`),
    ]),
  ].reverse();
  assert.equal(readPodcasts(rows.slice(0, 40)).episodes.length, 40);
  assert.equal(readPodcasts(rows).episodes.length, rows.length);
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

test('read in steps, they are the same', () => {
  const rows = [
    ...[101, 102, 103].map((n) => video(`Some Show #${n} - Something`)),
    video('Interview with Ann Known', { name: 'Somebody' }),
  ];
  const once = readPodcasts(rows);
  const steps = readingPodcasts(rows);
  let n = 0;
  let step = steps.next();
  while (!step.done) {
    n += 1;
    step = steps.next();
  }
  assert.ok(n > 3);
  assert.deepEqual(step.value, once);
  // What did not change stays the same object: its row on the page is not drawn again.
  const more = readPodcasts([...rows, video('Some Show #104 - Something')]);
  assert.equal(more.episodes.length, 5);
  for (const e of once.episodes) assert.ok(more.episodes.includes(e));
  assert.ok(
    more.shows.includes(once.shows.find((s) => s.channel === 'Somebody'))
  );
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

test('a show is one with “Podcast” or “Show” after its name, and without', () => {
  const { shows } = readPodcasts([
    ...[101, 102, 103].map((n) =>
      video(`Some Talk #${n} | Something`, { name: 'Mirror' })
    ),
    ...[104, 105, 106].map((n) =>
      video(`The Some Talk Podcast #${n} | Something`, { name: 'Mirror' })
    ),
    ...[201, 202, 203, 204].map((n) =>
      video(`Other Talk #${n} | Something`, { name: 'Mirror' })
    ),
  ]);
  assert.deepEqual(shows.map((s) => s.episodes.length).sort(), [4, 6]);
  assert.equal(partKeyOf('The Some Talk Show'), 'some talk');
  assert.equal(partKeyOf('Podcast'), 'podcast');
  assert.equal(shortName('The Some Talk Podcast'), 'Some Talk');
});

test('a show that stands after what the episode is about', () => {
  const { shows } = readPodcasts([
    ...[101, 102, 103, 104].map((n) =>
      video(`First Talk #${n} | Something`, { name: 'Mirror' })
    ),
    ...[201, 202, 203, 204].map((n) =>
      video(`Second Talk #${n} | Something`, { name: 'Mirror' })
    ),
    video('What it is about | Second Talk', {
      name: 'Mirror',
      about: 'In this episode of the podcast we talk about it.',
    }),
  ]);
  const second = shows.find((s) => s.title === 'Second Talk');
  assert.equal(second.episodes.length, 5);
  assert.equal(second.episodes[0].title, 'What it is about');
});

test('a channel has the name in its titles only when half of its episodes have it', () => {
  const titled = (withName) =>
    readPodcasts(
      Array.from({ length: 10 }, (_, i) =>
        video(
          i < withName
            ? `The Long Talk #${100 + i} | Something`
            : `Something ${i} on this podcast`,
          { name: 'Somebodys Podcast' }
        )
      )
    ).shows.map((s) => s.title);
  assert.deepEqual(titled(7), ['The Long Talk']);
  assert.deepEqual(titled(3), ['Somebodys Podcast']);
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
  // A number that was cut off is whole, too.
  const cut = {
    ...e,
    number: '45',
    row: {
      ...e.row,
      v: { ...e.row.v, title: 'What it is about | Some Show Ep. 45' },
    },
  };
  assert.equal(
    withTitle(cut, 'What it is about | Some Show Ep. 452').number,
    '452'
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
  const { episodes: list } = readPodcasts(
    Array.from({ length: 1000 }, (_, i) => video(`Some Show #${i} | Something`))
  );
  // (Another object for the same episode, as its show's page has.)
  const ends = (at) => {
    const part = around(list, { ...list[at] }, 100);
    return [list.indexOf(part[0]), list.indexOf(part.at(-1))];
  };
  assert.deepEqual(ends(0), [0, 99]);
  assert.deepEqual(ends(500), [450, 549]);
  assert.deepEqual(ends(999), [900, 999]);
  const [other] = readPodcasts([video('Other Podcast #1')]).episodes;
  assert.equal(around(list, other, 100)[0], list[0]);
  assert.equal(around(list, list[5], 1000), list);
});

test('how many there are, while older ones are missing', () => {
  assert.equal(howMany(3339, 'episode', true, true), '3,339 episodes');
  assert.equal(howMany(1, 'episode', true, true), '1 episode');
  assert.equal(howMany(3339, 'episode', false, true), '3,339+ episodes');
  assert.equal(howMany(0, 'episode', false, true), 'No episodes yet');
  assert.equal(
    howMany(3339, 'episode', false, false),
    'The newest 3,339 episodes'
  );
});

test('what is shown stays in its place while others come', () => {
  const held = (before, now, shown) =>
    heldOrder([...before], [...now], (x) => x, shown).join('');
  // Older ones: they are below anyway.
  assert.equal(held('fdb', 'fdba', 3), 'fdba');
  // One between those on the page goes behind them, one between the others to its place.
  assert.equal(held('fdb', 'fedb', 3), 'fdbe');
  assert.equal(held('fdba', 'fdcba', 2), 'fdcba');
  // One that is gone leaves no hole.
  assert.equal(held('fdb', 'feb', 3), 'fbe');
  const now = ['f', 'd', 'b', 'a'];
  assert.equal(
    heldOrder(['f', 'd'], now, (x) => x, 2),
    now
  );
});

test('one that is gone leaves its row, and the others stay where they are', () => {
  const held = (before, now) =>
    heldRow([...before], [...now], (x) =>
      now.includes(x) ? x : undefined
    ).join('');
  // A newer one that came meanwhile is not put before them.
  assert.equal(held('fdb', 'gfdba'), 'fdb');
  assert.equal(held('fdb', 'gfba'), 'fbg');
  assert.equal(held('fdb', 'fb'), 'fb');
  assert.equal(held('fdb', 'gca'), 'gca');
});

test('what is searched in is read a little at a time', () => {
  const lib = readPodcasts(
    Array.from({ length: 120 }, (_, i) => video(`Some Show #${i} - Something`))
  );
  let i = 0;
  let steps = 0;
  while (i < lib.episodes.length && steps < 10) {
    i = readTexts(lib, i, 0);
    steps += 1;
  }
  assert.equal(steps, 3);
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
      showPath({ channel: 'Mirror', part: 'first' }),
      { page: 'show', channel: 'Mirror', part: 'first' },
    ],
    // (As the addresses were before.)
    [
      '/podcasts/show/Mirror/the%20first%20show',
      { page: 'show', channel: 'Mirror', part: 'first' },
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
  assert.ok(PODCAST_SEARCHES.length <= 7);
  for (const one of [...PODCAST_SEARCHES, ...MORE_SEARCHES]) {
    assert.ok(one.limit > 0 && one.limit <= 5000);
    assert.ok(one.query || one.title || one.keywords?.length);
  }
  const { keywords } = PODCAST_SEARCHES.find((s) => s.keywords && !s.title);
  assert.ok(keywords.includes('.506.') && keywords.includes('.507.'));
});

/** A row as the node lists it. */
const listed = (title, description = '', name = 'Publisher') => ({
  name,
  identifier: 'qtube_vid_x_metadata',
  metadata: { title, description },
});
test('what a search for words finds goes by the rules of the searches', () => {
  for (const [title, description] of [
    ['Some Podcast'],
    ['Something', 'In this episode'],
    ['Some Show | Something', '**category:9;**'],
    ['Some Show #12', '**category:9;**'],
  ])
    assert.ok(isAskedFor(listed(title, description)), title);
  assert.ok(isAskedFor(listed('Something', '', 'Some Podcast')));
  for (const [title, description] of [
    ['Something'],
    ['Some Series #12', '**category:2;**'],
    ['Some Film | Something', '**category:1;**'],
  ])
    assert.ok(!isAskedFor(listed(title, description)), title);
  assert.ok(!isAskedFor({ name: 'Somebody', identifier: 'x' }));
});

test('words are looked for by the longest one, and as they stand', () => {
  assert.deepEqual(
    searchesFor(' Ann  Known: ').map((s) => s.query),
    ['known', 'ann known']
  );
  assert.deepEqual(
    searchesFor('known').map((s) => s.query),
    ['known']
  );
  assert.deepEqual(searchesFor('a b'), []);
});

/** A node with these rows ({ v, about }, and `in`: the searches that find it), as rows.ts asks it. */
const nodeWith = (rows) => {
  const asked = [];
  const ask = async (search, later) => {
    asked.push({ ...search, later });
    const all = rows
      .filter(
        (r) =>
          (!search.before || r.v.created < search.before) &&
          (!search.after || r.v.created > search.after) &&
          (search.title
            ? r.v.title.toLowerCase().includes(search.title)
            : search.query
              ? r.v.title.toLowerCase().includes(search.query)
              : !search.keywords)
      )
      .sort((a, b) => b.v.created - a.v.created);
    const page = all.slice(0, search.limit);
    return {
      rows: page.map((r) => ({ ...r, v: { ...r.v } })),
      last: page.at(-1)?.v.created ?? null,
      more: page.length >= search.limit,
    };
  };
  return { ask, asked };
};
const many = (n, title) =>
  Array.from({ length: n }, (_, i) => ({
    v: {
      name: 'Publisher',
      metadataId: `m${i}_metadata`,
      title: title(i),
      created: 1000 + i,
      size: 100,
    },
    about: '',
  }));

test('the newest come first, then the older ones page by page, each once', async () => {
  const all = many(5000, (i) => `Some Show | Something ${i}`);
  const { ask, asked } = nodeWith(all);
  const rows = podcastRows(ask);
  assert.deepEqual(await rows.older(), {
    rows: [],
    whole: false,
    fresh: 0,
    joined: null,
  });
  const first = await rows.newest();
  assert.equal(first.rows.length, 1200);
  assert.equal(first.rows[0].v.created, 5999);
  assert.equal(first.whole, false);
  assert.ok(asked.every((s) => !s.later));
  asked.length = 0;
  let known = first;
  let pages = 0;
  while (!known.whole && pages < 50) {
    const before = known;
    known = await rows.older();
    pages += 1;
    // The ones that are there stay the same, and before the others.
    assert.ok(before.rows.every((row, i) => row === known.rows[i]));
    assert.equal(known.fresh, first.fresh);
  }
  assert.equal(known.whole, true);
  assert.equal(known.rows.length, 5000);
  assert.ok(asked.every((s) => s.later && s.limit <= 2000));
  // The whole list is not asked for again.
  const n = asked.length;
  assert.equal(await rows.older(), known);
  assert.equal(asked.length, n);
});

test('many of the same moment are not lost, nor asked for without end', async () => {
  const all = many(4000, (i) => `Some Show | Something ${i}`);
  for (const r of all.slice(0, 2700)) r.v.created = 1000;
  const { ask } = nodeWith(all);
  const rows = podcastRows(ask);
  let known = await rows.newest();
  let pages = 0;
  while (!known.whole && pages < 50) {
    known = await rows.older();
    pages += 1;
  }
  assert.ok(known.whole && pages < 20);
});

test('two that ask for older ones get the same page, and a page that failed comes again', async () => {
  const node = nodeWith(many(3000, (i) => `Some Show | Something ${i}`));
  let fails = false;
  const rows = podcastRows(async (search, later) => {
    if (fails) throw new Error('No answer');
    return node.ask(search, later);
  });
  await rows.newest();
  node.asked.length = 0;
  await Promise.all([rows.older(), rows.older()]);
  assert.equal(node.asked.length, 1);
  const before = rows.now();
  fails = true;
  await assert.rejects(rows.older());
  assert.equal(rows.now(), before);
  fails = false;
  let known = before;
  for (let i = 0; i < 20 && !known.whole; i += 1) known = await rows.older();
  assert.equal(known.rows.length, 3000);
});

test('after the first time only what came since is asked for', async () => {
  const day = 24 * 3600_000;
  const all = many(100, (i) => `Some Show | Something ${i}`);
  all.forEach((r, i) => {
    r.v.created = (100 + i) * day;
  });
  const { ask, asked } = nodeWith(all);
  const rows = podcastRows(ask);
  const first = await rows.newest();
  asked.length = 0;
  const same = await rows.newest();
  assert.equal(same, first);
  assert.ok(asked.length <= 2);
  assert.ok(asked.some((s) => s.after > 190 * day));
  all.push({
    v: { ...all[0].v, metadataId: 'new_metadata', created: 200 * day },
    about: '',
  });
  const now = await rows.newest();
  assert.equal(now.rows[0].v.metadataId, 'new_metadata');
  assert.equal(now.rows.length, 101);
  assert.notEqual(now.fresh, first.fresh);
});

test('words find old ones before the rest is there', async () => {
  const all = many(5000, (i) =>
    i === 3 ? 'Some Show | Ann Known: Something' : `Some Show | Something ${i}`
  );
  const { ask } = nodeWith(all);
  const rows = podcastRows(ask);
  await rows.newest();
  const has = () => rows.now().rows.some((r) => /Ann Known/.test(r.v.title));
  assert.equal(has(), false);
  assert.equal(await rows.withWords('ann known'), true);
  assert.equal(has(), true);
  assert.equal(rows.now().whole, false);
  // Too many for one answer.
  assert.equal(await rows.withWords('something'), false);
});
