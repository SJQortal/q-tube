// Genres and categories (src/qt/lib/genres.ts): one idea each, several per title, and still found
// by the apps that know only Q-Tube's old codes.
//
// Run: node --experimental-strip-types --no-warnings --test scripts/test-genres.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  categories as oldCategories,
  subCategories as oldSubs,
} from '../src/constants/Categories.ts';
import {
  GENRES_MAX,
  INTERVIEW,
  MOVIE_GENRES,
  MUSIC,
  MUSIC_VIDEO_GENRES,
  NO_GENRE,
  PODCAST,
  PODCAST_TOPICS,
  SERIES_GENRES,
  TOP_CATEGORIES,
  VIDEO_GENRES,
  chosenGenres,
  cleanGenres,
  countGenres,
  exactGenres,
  filedAs,
  filedAsKind,
  filedFrom,
  filedFromHeader,
  filedKind,
  filedUnder,
  filedWith,
  findGenres,
  findIn,
  genreKeywords,
  genreName,
  genreNameEn,
  genreIcon,
  genreNames,
  genreOverlap,
  genresAlong,
  genresFor,
  genreSearches,
  genresOf,
  genreTags,
  genresKey,
  headerCodes,
  inEveryGenre,
  inGenre,
  isNew,
  isVideoCategory,
  likeness,
  mainGenre,
  oldChoice,
  pickedGenres,
  qdnDescription,
  readCategories,
  readGenres,
  writeIds,
} from '../src/qt/lib/genres.ts';
import { CATEGORY_ART } from '../src/qt/lib/categoryArt.ts';
import { setTexts } from '../src/qt/lib/i18n.ts';
import { MUSIC_GENRES, musicGenreName } from '../src/qt/lib/music/genres.ts';
import {
  categoryPath,
  musicFiled,
  musicGenreOf,
  videoGenreOf,
} from '../src/qt/lib/music/videoGenres.ts';

const LISTS = { MOVIE_GENRES, SERIES_GENRES, VIDEO_GENRES };
const id = (list, name) => {
  const hit = list.find((x) => x.name === name);
  assert.ok(hit, `there is a ${name}`);
  return hit.id;
};
const movie = (...names) => names.map((n) => id(MOVIE_GENRES, n));
const series = (...names) => names.map((n) => id(SERIES_GENRES, n));
const video = (...names) => names.map((n) => id(VIDEO_GENRES, n));
/** A title published now with these genres: its document's fields and its QDN description. */
function publish(genres, text = 'Some words') {
  const doc = { ...filedUnder(genres), genres };
  return { doc, description: `**${headerCodes(doc)}code:Ab1cD**${text}` };
}
/** How the older apps look for a category and genre (Q-Tube's filter: the description has it). */
const oldFilter = (description, category, sub) =>
  description
    .toLowerCase()
    .includes(
      sub ? `category:${category};subcategory:${sub}` : `category:${category};`
    );
/** The node's keyword search: any of the words, anywhere in the description. */
const nodeFinds = (description, genre) =>
  genreKeywords(genre).some((k) =>
    description.toLowerCase().includes(k.toLowerCase())
  );

test('every genre is one idea, with an id, a name and an icon of its own', () => {
  const ids = Object.values(LISTS).flatMap((l) => l.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length, 'no id is used twice');
  for (const [name, list] of Object.entries(LISTS)) {
    assert.equal(new Set(list.map((x) => x.name)).size, list.length, name);
    assert.equal(
      new Set(list.map((x) => x.icon)).size,
      list.length,
      `${name}: icons`
    );
    for (const x of list)
      assert.ok(!/[&/]| and /.test(x.name), `${x.name} is one idea`);
  }
});

test('each one has a drawing, the same wherever it has the same name', () => {
  const drawn = new Map();
  for (const x of Object.values(LISTS).flat()) {
    const art = CATEGORY_ART[genreIcon(x.id)];
    assert.ok(art?.length, `${x.name} has one`);
    assert.ok(
      art.some(([part]) => 'ASea'.includes(part)),
      `${x.name} has more than one tone`
    );
    assert.equal(drawn.get(x.name) ?? x.icon, x.icon, `${x.name} has only one`);
    drawn.set(x.name, x.icon);
  }
  // Movies, TV Series and the ones from before have one too.
  for (const one of [1, 2, ...oldCategories.map((c) => c.id)])
    assert.ok(CATEGORY_ART[genreIcon(one)], String(one));
  assert.equal(genreIcon(104), 'fantasy');
  assert.equal(genreIcon(12345), undefined);
  // None is drawn for nothing, and every path starts somewhere and says only what a path can.
  const used = new Set(['movies', 'tv', ...drawn.values()]);
  for (const [name, art] of Object.entries(CATEGORY_ART)) {
    assert.ok(used.has(name), `${name} is a category's`);
    for (const [, path] of art)
      assert.match(path, /^M[-\d.\sMmLlHhVvCcSsQqTtAaZz]+$/, name);
  }
});

test('each one is filed under a category and subcategory the older apps have', () => {
  const cats = new Set(oldCategories.map((c) => c.id));
  for (const list of Object.values(LISTS))
    for (const x of list) {
      const [c, s] = x.old;
      assert.ok(cats.has(c), `${x.name}: category ${c}`);
      if (s !== null)
        assert.ok(
          oldSubs[c]?.some((o) => o.id === s),
          `${x.name}: subcategory ${s}`
        );
    }
});

test('no old genre or category is lost: each shows somewhere, by a name', () => {
  // Attributes, not genres: nobody can pick them any more, their titles keep the name.
  const noPlace = new Set([113, 114, 214]);
  for (const c of [1, 2])
    for (const s of oldSubs[c]) {
      const v = { category: c, subcategory: s.id };
      if (!noPlace.has(s.id))
        assert.ok(genresOf(v).length, `${s.name} (${s.id})`);
      assert.ok(genreTags(v).length, `${s.name} has a name`);
    }
  for (const c of oldCategories.filter((x) => x.id > 2)) {
    const v = { category: c.id, subcategory: null };
    assert.ok(genresOf(v).length, c.name);
    assert.ok(genreTags(v)[0].name, `${c.name} has a name`);
  }
});

test('a title from before shows under each part of its old genre, by its old name', () => {
  const v = { category: 1, subcategory: 104 };
  for (const g of movie('Fantasy', 'Sci-Fi')) assert.ok(inGenre(v, g));
  assert.ok(!inGenre(v, movie('Adventure')[0]));
  assert.deepEqual(genreTags(v), [
    { id: 104, name: 'Fantasy & Science Fiction' },
  ]);
  // A link to the old genre, or the old category, still finds them.
  assert.ok(inGenre(v, 104));
  assert.ok(inGenre({ category: 9, subcategory: null }, 9));
  for (const g of video('News', 'Politics'))
    assert.ok(inGenre({ category: 9 }, g));
  assert.ok(!inGenre({ category: 9 }, video('World Affairs')[0]));
});

test('its owner is offered the parts of the old one', () => {
  assert.deepEqual(oldChoice({ category: 1, subcategory: 104 }), {
    name: 'Fantasy & Science Fiction',
    now: movie('Fantasy', 'Sci-Fi'),
  });
  assert.equal(oldChoice({ category: 1, subcategory: 102 }), null);
  assert.equal(
    oldChoice({ ...filedUnder(movie('Sci-Fi')), genres: movie('Sci-Fi') }),
    null
  );
});

test('a comedy romance is both, and nothing else', () => {
  const { doc, description } = publish(movie('Romance', 'Comedy'));
  const v = filedFromHeader(description);
  assert.deepEqual(genresOf(v), movie('Romance', 'Comedy'));
  assert.deepEqual(genresOf(doc), movie('Romance', 'Comedy'));
  assert.deepEqual(
    genreTags(v).map((t) => t.name),
    ['Romance', 'Comedy']
  );
  assert.ok(!inGenre(v, movie('Drama')[0]));
});

test('a sci-fi adventure is not fantasy, nor action', () => {
  const v = filedFromHeader(publish(movie('Sci-Fi', 'Adventure')).description);
  assert.ok(
    inGenre(v, movie('Sci-Fi')[0]) && inGenre(v, movie('Adventure')[0])
  );
  assert.ok(
    !inGenre(v, movie('Fantasy')[0]) && !inGenre(v, movie('Action')[0])
  );
});

test('the older apps find a title under the old genre of each of its genres', () => {
  const { doc, description } = publish(movie('Sci-Fi', 'Adventure', 'Comedy'));
  assert.deepEqual([doc.category, doc.subcategory], [1, 104]);
  for (const s of [104, 101, 102])
    assert.ok(oldFilter(description, 1, s), String(s));
  assert.ok(!oldFilter(description, 1, 105));
  // Subscreen and Q-Tube read the first ones as the title's own.
  assert.equal(/(?:^|[^\w])category:(\d+)(?!\d)/.exec(description)[1], '1');
  assert.equal(/subcategory:(\d+)(?!\d)/.exec(description)[1], '104');
  assert.match(description, /^\*\*category:1;subcategory:104;/);
  // The original playlist editor looks for the part that starts with "code:".
  const parts = description.split('**')[1].split(';');
  assert.equal(
    parts.find((p) => p.startsWith('code:')),
    'code:Ab1cD'
  );
});

test('a video in several categories is found in each of them, in the older apps too', () => {
  const { doc, description } = publish(
    video('Health', 'Science', 'Documentary')
  );
  assert.deepEqual([doc.category, doc.subcategory], [13, null]);
  assert.ok(oldFilter(description, 13) && oldFilter(description, 12));
  assert.ok(oldFilter(description, 4, 402), 'Education › Documentary');
  assert.ok(
    !oldFilter(description, 1) && !oldFilter(description, 2),
    'never a movie or a series'
  );
});

test('a political podcast is filed under News & Politics, not Lifestyle', () => {
  const { doc, description } = publish(video('Podcast', 'Politics'));
  assert.equal(doc.category, 9);
  assert.ok(!oldFilter(description, 5));
  assert.deepEqual(
    genreTags(doc).map((t) => t.name),
    ['Podcast', 'Politics']
  );
  // A podcast about nothing in the list still has a place there.
  assert.equal(filedUnder(video('Podcast')).category, 5);
});

test('the node finds every title of a genre by its words', () => {
  const now = [
    ...MOVIE_GENRES.map((x) => [x.id]),
    ...SERIES_GENRES.map((x) => [x.id]),
    ...VIDEO_GENRES.map((x) => [x.id]),
    movie('Sci-Fi', 'Adventure', 'Comedy', 'Family'),
    series('Anime', 'Fantasy', 'Kids'),
    video('Crypto', 'AI', 'Tutorial', 'Qortal'),
  ];
  for (const list of now) {
    const { description } = publish(list);
    for (const one of list)
      assert.ok(nodeFinds(description, one), `${genreName(one)} (${one})`);
  }
  const before = [
    ...[1, 2].flatMap((c) => oldSubs[c].map((s) => [c, s.id])),
    ...oldCategories.filter((c) => c.id > 2).map((c) => [c.id, null]),
    [4, 400],
    [4, 401],
    [4, 402],
    [13, 106],
    [1, 116],
  ];
  for (const [c, s] of before) {
    const description = `**category:${c};subcategory:${s ?? ''};code:Ab1cD**x`;
    for (const one of genresOf({ category: c, subcategory: s }))
      assert.ok(
        nodeFinds(description, one),
        `${c}/${s} under ${genreName(one)}`
      );
  }
});

test('both at once: only a title whose owner said so', () => {
  const [fantasy, sciFi] = movie('Fantasy', 'Sci-Fi');
  assert.ok(!inEveryGenre({ category: 1, subcategory: 104 }, [fantasy, sciFi]));
  const both = { ...filedUnder([sciFi, fantasy]), genres: [sciFi, fantasy] };
  assert.ok(inEveryGenre(both, [fantasy, sciFi]));
  assert.ok(
    !inEveryGenre({ ...filedUnder([sciFi]), genres: [sciFi] }, [fantasy, sciFi])
  );
  assert.ok(inEveryGenre({ category: 1, subcategory: 104 }, [fantasy]));
});

test('old codes that say two things count for both, a pair for one at a time', () => {
  // Health + Documentary, and one of News or Politics + Documentary.
  assert.ok(
    inEveryGenre(
      { category: 13, subcategory: 402 },
      video('Health', 'Documentary')
    )
  );
  const old = { category: 9, subcategory: 402 };
  assert.ok(inEveryGenre(old, video('News', 'Documentary')));
  assert.ok(!inEveryGenre(old, video('News', 'Politics')));
  // Space is Science too: both at once is no contradiction.
  const space = { ...filedUnder(video('Space')), genres: video('Space') };
  assert.ok(inEveryGenre(space, video('Science', 'Space')));
});

test('without a genre', () => {
  assert.ok(inGenre({ category: 1 }, 0));
  assert.ok(!inGenre({ category: 1, subcategory: 103 }, 0));
  assert.ok(
    inGenre({ category: 1, subcategory: 113 }, 113),
    'an old one no longer offered'
  );
});

test('a description is cut to what QDN keeps, never inside a letter', () => {
  const codes = headerCodes(publish(movie('Sci-Fi', 'Adventure')).doc);
  const long = qdnDescription(codes, 'Ünïcödé — фильм '.repeat(30));
  assert.ok(Buffer.byteLength(long) <= 240 && Buffer.byteLength(long) > 236);
  assert.ok(!long.includes('\ufffd'));
  assert.equal(qdnDescription(codes, 'Short'), `**${codes}**Short`);
});

test('the lists Home shows exist', () => {
  for (const one of TOP_CATEGORIES) assert.ok(genreName(one), String(one));
  assert.equal(new Set(TOP_CATEGORIES).size, TOP_CATEGORIES.length);
  for (const one of TOP_CATEGORIES.slice(2))
    assert.ok(isVideoCategory(one), String(one));
  assert.ok(isVideoCategory(9) && !isVideoCategory(104) && !isVideoCategory(1));
  assert.equal(
    TOP_CATEGORIES.find(isNew),
    undefined,
    'none without videos yet'
  );
  assert.ok(video('Crypto', 'Space', 'Podcast').every(isNew));
});

test('an older app changed the genre since: what it wrote counts', () => {
  const genres = movie('Sci-Fi', 'Adventure');
  assert.deepEqual(
    exactGenres({ category: 1, subcategory: 104, genres }),
    genres
  );
  const changed = { category: 1, subcategory: 103, genres };
  assert.equal(exactGenres(changed), null);
  assert.deepEqual(genresOf(changed), movie('Drama'));
  assert.equal(headerCodes(changed), 'category:1;subcategory:103;');
  // Moved out of Movies altogether.
  assert.deepEqual(genresOf({ category: 23, subcategory: null, genres }), [23]);
});

test('unknown, repeated and too many genres are left out', () => {
  const four = movie('Action', 'Comedy', 'Crime', 'Thriller');
  assert.deepEqual(cleanGenres([...four, ...movie('Drama')], 'movie'), four);
  assert.equal(four.length, GENRES_MAX);
  assert.deepEqual(cleanGenres([102, '102', 9999, null, 205], 'movie'), [102]);
  assert.deepEqual(cleanGenres('102', 'movie'), []);
  // A code that belongs to another category says nothing about a movie.
  assert.deepEqual(genresOf({ category: 1, subcategory: 99 }), []);
});

test('Documentary and Tutorial on any video, as they were stamped before', () => {
  const names = (v) => genresOf(v).map(genreName);
  assert.deepEqual(names({ category: 4, subcategory: 402 }), [
    'Education',
    'Documentary',
  ]);
  assert.deepEqual(names({ category: 13, subcategory: 106 }), [
    'Health',
    'Documentary',
  ]);
  assert.deepEqual(names({ category: 20, subcategory: 400 }), [
    'Business',
    'Finance',
    'Tutorial',
  ]);
  assert.deepEqual(names({ category: 22, subcategory: 499 }), ['Religion']);
});

test('Space shows under Science too, Blockchain under Technology, cartoons under Animation', () => {
  assert.ok(
    inGenre({ ...filedUnder(video('Space')), genres: video('Space') }, 12)
  );
  const { doc, description } = publish(video('Blockchain'));
  assert.ok(inGenre(filedFromHeader(description), 7));
  assert.ok(!inGenre(doc, video('Crypto')[0]));
  assert.ok(nodeFinds(description, 7) && oldFilter(description, 7));
  assert.ok(inGenre({ category: 25 }, video('Animation')[0]));
  assert.deepEqual(genreTags({ category: 25 }), [
    { id: 11, name: 'Animation' },
  ]);
});

test('the most genres a title has still leave room for its words', () => {
  // QDN keeps 240 bytes of a description.
  let longest = 0;
  for (const list of [MOVIE_GENRES, SERIES_GENRES, VIDEO_GENRES]) {
    const wide = [...list].filter((x) => !x.form);
    for (let i = 0; i + 4 <= wide.length; i++) {
      const { description } = publish(
        wide.slice(i, i + 4).map((x) => x.id),
        ''
      );
      longest = Math.max(longest, Buffer.byteLength(description));
    }
  }
  assert.ok(longest <= 160, `the longest start is ${longest} bytes`);
});

test('several at once: the searches find exactly the videos that are all of them', () => {
  const rows = [
    ...[
      video('Science', 'Documentary'),
      video('Space', 'Documentary', 'Qortal'),
      video('News', 'Politics'),
      video('Documentary', 'Politics'),
      video('Health', 'Podcast'),
      video('Science'),
      video('Education', 'Tutorial'),
    ].map((g) => publish(g).description),
    ...[
      [4, 402],
      [4, 400],
      [4, 401],
      [4, null],
      [12, 402],
      [13, 106],
      [9, 402],
      [9, null],
      [20, 400],
      [12, null],
    ].map(([c, s]) => `**category:${c};subcategory:${s ?? ''};code:Ab1cD**x`),
  ];
  const picks = [
    video('Science', 'Documentary'),
    video('Documentary', 'Science'),
    video('News', 'Politics'),
    video('Health', 'Documentary'),
    video('News', 'Documentary'),
    video('Politics', 'Documentary'),
    video('Education', 'Tutorial'),
    video('Education', 'Documentary'),
    video('Education', 'Qortal'),
    video('Finance', 'Tutorial'),
    video('Health', 'Podcast'),
    video('Space', 'Documentary', 'Qortal'),
    video('Science'),
    video('News'),
    [9],
  ];
  for (const ids of picks) {
    const found = rows.filter((d) =>
      genreSearches(ids).some(
        (q) =>
          (!q.description || d.includes(q.description)) &&
          q.keywords.some((k) => d.includes(k))
      )
    );
    const right = rows.filter((d) => inEveryGenre(filedFromHeader(d), ids));
    for (const d of right)
      assert.ok(found.includes(d), `${genreNames(ids)}: ${d}`);
    if (ids.length > 1)
      assert.ok(right.length, `${genreNames(ids)} has a video in this test`);
  }
});

test('a choice in an address', () => {
  assert.deepEqual(readCategories('12-402'), [12, 402]);
  assert.deepEqual(readCategories('12'), [12]);
  assert.deepEqual(readCategories('9'), [9], 'an old link');
  assert.deepEqual(readCategories('12-12-7777-104'), [12]);
  assert.deepEqual(readCategories('3-1'), [1], 'Movies is a page of its own');
  assert.deepEqual(readCategories(null), []);
  assert.deepEqual(readGenres('133-121', 1), [133, 121]);
  assert.deepEqual(readGenres('104', 1), [104], 'an old link');
  assert.deepEqual(readGenres('0', 2), [0]);
  assert.deepEqual(
    readGenres('133', 2),
    [],
    'a movie genre says nothing in TV Series'
  );
  assert.equal(writeIds([12, 402]), '12-402');
  assert.equal(writeIds([]), null);
});

test('what two titles have in common', () => {
  const [a, b] = [movie('Comedy', 'Romance'), movie('Comedy')].map((g) => ({
    ...filedUnder(g),
    genres: g,
  }));
  assert.equal(genreOverlap(a, a), 1);
  assert.equal(genreOverlap(a, b), 0.5);
  assert.equal(genreOverlap(b, { category: 1, subcategory: 103 }), 0);
  assert.equal(genreOverlap({ category: 9 }, { category: 9 }), 1);
  assert.equal(
    mainGenre({
      ...filedUnder(video('Podcast', 'Politics')),
      genres: video('Podcast', 'Politics'),
    }),
    902
  );
  assert.equal(mainGenre({ category: 9 }), 9);
});

test('typing finds a genre by its name or another word for it', () => {
  const names = (list, t) => findGenres(list, t).map((x) => x.name);
  assert.equal(names(MOVIE_GENRES, 'scifi')[0], 'Sci-Fi');
  assert.equal(names(MOVIE_GENRES, 'science fic')[0], 'Sci-Fi');
  assert.equal(names(VIDEO_GENRES, 'cartoon')[0], 'Animation');
  assert.equal(names(VIDEO_GENRES, 'cooking')[0], 'Food');
  assert.equal(names(VIDEO_GENRES, 'cars')[0], 'Vehicles');
  assert.equal(names(VIDEO_GENRES, 'blockchain')[0], 'Blockchain');
  assert.equal(names(VIDEO_GENRES, 'bitcoin')[0], 'Crypto');
  assert.deepEqual(names(MOVIE_GENRES, 'zzz'), []);
  assert.equal(names(MOVIE_GENRES, '').length, MOVIE_GENRES.length);
});

test('in another language: its names are shown and found, the English ones are compared', () => {
  const names = (list, typed) => findGenres(list, typed).map((x) => x.name);
  try {
    setTexts('es', {
      Comedy: 'Comedia',
      Mystery: 'Misterio',
      Music: 'Música',
      History: 'Historial',
      'History ## the past': 'Historia',
      'Mystery & Crime': 'Misterio y crimen',
      'No genre': 'Sin género',
    });
    assert.equal(genreName(COMEDY), 'Comedia');
    assert.equal(genreNameEn(COMEDY), 'Comedy');
    // Not the list of what was watched.
    assert.equal(genreName(127), 'Historia');
    assert.equal(genreNames([COMEDY, NO_GENRE]), 'Comedia + Sin género');
    assert.deepEqual(genreTags({ category: 1, subcategory: 110 }), [
      { id: 110, name: 'Misterio y crimen' },
    ]);
    // By the name shown, with or without its accents, and by the English one.
    assert.deepEqual(names(MOVIE_GENRES, 'misterio'), ['Mystery']);
    assert.deepEqual(names(MOVIE_GENRES, 'myst'), ['Mystery']);
    assert.equal(names(VIDEO_GENRES, 'musica')[0], 'Music');
    assert.equal(names(VIDEO_GENRES, 'MÚSICA')[0], 'Music');
    assert.equal(names(VIDEO_GENRES, 'cooking')[0], 'Food');
    // Comedy stays Comedy as a movie becomes a video.
    assert.deepEqual(filedAsKind(filed(COMEDY), 'video').genres, [16]);
  } finally {
    setTexts('en');
  }
});

const SCI_FI = 133;
const ADVENTURE = 121;
const COMEDY = 102;
const filed = (...genres) => filedAs('movie', genres);
const oldMovie = (subcategory) => ({ category: 1, subcategory });

test('how many titles each genre has, and what goes along with the chosen ones', () => {
  const list = [
    filed(SCI_FI, ADVENTURE),
    filed(SCI_FI, COMEDY),
    filed(COMEDY),
    oldMovie(108),
    { category: 1, subcategory: null },
  ];
  const count = countGenres(list);
  assert.equal(count.get(COMEDY), 2);
  assert.equal(count.get(0), 1, 'one without a genre');
  const along = genresAlong(list, [SCI_FI]);
  assert.equal(along.get(ADVENTURE), 1);
  assert.equal(along.get(COMEDY), 1);
  assert.equal(along.has(SCI_FI), false, 'not itself');
  assert.equal(
    along.has(126),
    false,
    'an old Fantasy & SciFi title is not said to be both'
  );
  assert.equal(genresAlong(list, []).size, 0);
  assert.equal(genresAlong(list, [0]).size, 0, 'nothing goes with "No genre"');
});

test('"No genre" stands alone in an address', () => {
  assert.deepEqual(readGenres('0-133', 1), [0]);
  assert.deepEqual(readGenres('133-133-121', 1), [SCI_FI, ADVENTURE]);
});

test('how alike two titles are', () => {
  const a = filed(SCI_FI, ADVENTURE);
  assert.equal(likeness(a, a), 1);
  assert.ok(likeness(a, filed(SCI_FI, COMEDY)) > likeness(a, filed(COMEDY)));
  assert.ok(likeness(a, filed(COMEDY)) > likeness(a, filedAs('video', [12])));
  assert.equal(likeness(a, { category: null }), 0);
});

test('music that does not say its kind is as much like Rock as like any music', () => {
  const rock = filedAs('music', [302]);
  const plain = filedAs('music', []);
  const before = { category: MUSIC, subcategory: null };
  for (const one of [plain, before]) {
    assert.equal(likeness(one, rock), 1);
    assert.equal(likeness(rock, one), 1);
    assert.equal(likeness(one, plain), 1);
  }
  assert.equal(likeness(rock, filedAs('music', [315])), 0.5, 'Blues is not');
  assert.equal(likeness(rock, filedAs('music', [302])), 1);
  assert.equal(likeness(plain, filedAs('video', [16])), 0);
  // What else it is still counts.
  assert.ok(likeness(plain, filedAs('music', [302, 402])) < 1);
});

test('a search in the categories of a video: its own first, and Enter picks one of them only', () => {
  const others = MUSIC_VIDEO_GENRES.filter((x) => x.name !== 'Other');
  const own = (x) => VIDEO_GENRES.includes(x);
  for (const typed of [
    'world',
    'meditation',
    'healing',
    'country',
    'folk',
    'house',
    'soul',
    'yoga',
    'techno',
    'rock',
    'music',
    'film',
    'a',
  ]) {
    const { found, first } = findIn(VIDEO_GENRES, others, typed);
    assert.ok(found.length, typed);
    assert.ok(!first || (own(first) && first === found[0]), typed);
    const lastOwn = found.findLastIndex(own);
    assert.ok(found.slice(0, lastOwn + 1).every(own), typed);
    assert.equal(new Set(found).size, found.length, typed);
  }
  const enter = (typed) => findIn(VIDEO_GENRES, others, typed).first?.name;
  assert.equal(enter('rock'), undefined, 'a kind of music is there to press');
  assert.equal(enter('techno'), 'Technology');
  assert.equal(enter('music'), 'Music');
  // In Music itself its kinds are what Enter picks.
  assert.equal(findIn(genresFor('music'), [], 'techno').first.name, 'Techno');
});

test('picking in the form: what is kept from before, and a change of kind', () => {
  assert.deepEqual(pickedGenres(filed(SCI_FI, ADVENTURE)), [SCI_FI, ADVENTURE]);
  assert.deepEqual(pickedGenres(oldMovie(COMEDY)), [COMEDY], 'one idea stays');
  assert.deepEqual(pickedGenres(oldMovie(108)), [], 'of two the owner picks');
  assert.deepEqual(pickedGenres({ category: 12, subcategory: null }), [12]);
  assert.deepEqual(filedAs('movie', []), {
    category: 1,
    subcategory: null,
    genres: [],
  });
  assert.deepEqual(filedAs('video', []), {
    category: null,
    subcategory: null,
    genres: [],
  });
  const series = filedAsKind(filed(COMEDY, SCI_FI), 'series');
  assert.equal(series.category, 2);
  assert.deepEqual(series.genres.map(genreName), ['Comedy', 'Sci-Fi']);
  assert.deepEqual(exactGenres(series), series.genres);
  assert.equal(filedAsKind(series, 'video').category, 16, 'Comedy videos');
});

test('a documentary about education keeps the place older apps have for it', () => {
  assert.deepEqual(filedUnder([4, 402]), { category: 4, subcategory: 402 });
  assert.deepEqual(filedUnder([12, 402]), { category: 12, subcategory: null });
  const codes = headerCodes(filedAs('video', [4, 402]));
  assert.equal(codes, 'category:4;subcategory:402;g:.4.402.;');
});

// ------------------------------------------------------------ Music and podcasts

const music = (...names) => names.map((n) => id(MUSIC_VIDEO_GENRES, n));
/** As it is published (publishVideo.ts, metaDoc.ts): the document and its QDN description. */
const written = (v, text = 'Some words') => ({
  doc: {
    category: v.category,
    subcategory: v.subcategory ?? '',
    ...genresKey(v.genres),
  },
  description: qdnDescription(`${headerCodes(v)}code:Ab1cD`, text),
});
const readBack = ({ doc, description }) => {
  const byDoc = filedFrom(JSON.parse(JSON.stringify(doc)));
  const byHeader = filedFromHeader(description);
  assert.deepEqual(byDoc.genres, byHeader.genres ?? []);
  assert.equal(byDoc.category, byHeader.category);
  return byDoc;
};

test('the kinds of music are those of Music, with ids of their own', () => {
  assert.deepEqual(
    MUSIC_VIDEO_GENRES.map((x) => [musicGenreOf(x.id), x.name]),
    MUSIC_GENRES.map((g) => [g, musicGenreName(g)])
  );
  const others = Object.values(LISTS).flatMap((l) => l.map((x) => x.id));
  for (const x of MUSIC_VIDEO_GENRES) {
    assert.ok(x.id > 300 && x.id < 400 && !others.includes(x.id), x.name);
    assert.deepEqual(x.old, [MUSIC, null], x.name);
    assert.equal(videoGenreOf(musicGenreOf(x.id)), x.id);
    assert.ok(CATEGORY_ART[genreIcon(x.id)], x.name);
  }
  assert.equal(musicGenreOf(MUSIC), null);
  assert.equal(categoryPath(302), '/music/videos/rock');
  assert.equal(categoryPath(MUSIC), '/?cat=3');
});

test('the lists of all categories have Music, not its kinds', () => {
  for (const x of [...VIDEO_GENRES.map((g) => g.id), ...TOP_CATEGORIES])
    assert.equal(musicGenreOf(x), null);
  assert.deepEqual(findGenres(VIDEO_GENRES, 'reggae'), []);
  assert.deepEqual(
    findGenres(genresFor('music'), 'dub').map((x) => x.name),
    ['Reggae & Dub', 'Electronic & Dance']
  );
});

test('a music video: Music for the older apps, its kinds exactly', () => {
  const v = filedAs('music', music('Rock', 'Blues'));
  const { doc, description } = written(v);
  assert.deepEqual(doc, { category: 3, subcategory: '', genres: [302, 315] });
  assert.equal(
    description,
    '**category:3;subcategory:;g:.302.315.;code:Ab1cD**Some words'
  );
  assert.ok(oldFilter(description, 3), 'the older apps find it');
  for (const one of [MUSIC, 302, 315]) {
    assert.ok(nodeFinds(description, one), `the node finds it by ${one}`);
    assert.ok(inGenre(filedFromHeader(description), one));
  }
  assert.ok(!inGenre(filedFromHeader(description), 303));
  const back = readBack({ doc, description });
  assert.equal(filedKind(back), 'music');
  assert.deepEqual(chosenGenres(back), v.genres);
  assert.deepEqual(musicFiled(back), ['rock', 'blues']);
  assert.deepEqual(
    genreTags(back).map((x) => x.name),
    ['Rock', 'Blues']
  );
  assert.equal(mainGenre(back), MUSIC, 'others like it: all of Music');
  // Changed since by an app that knows only the old fields.
  assert.equal(exactGenres({ ...back, category: 12 }), null);
});

test('music without a kind is plain Music, as it always was', () => {
  const v = filedAs('music', []);
  assert.deepEqual(v, { category: 3, subcategory: null, genres: [MUSIC] });
  const before = filedFromHeader('**category:3;subcategory:;code:abcde**x');
  for (const one of [v, before]) {
    assert.equal(filedKind(one), 'music');
    assert.deepEqual(chosenGenres(one), []);
    assert.equal(musicFiled(one), null);
  }
  // A kind picked for it takes the place of plain Music, and gives it back.
  const rock = filedWith(v, 'music', music('Rock'));
  assert.deepEqual(rock.genres, music('Rock'));
  assert.deepEqual(filedWith(rock, 'music', []).genres, [MUSIC]);
});

test('a music video from before that is about something else as well', () => {
  const both = filedAs('video', [MUSIC, 26]);
  assert.equal(filedKind(both), 'music');
  assert.deepEqual(filedWith(both, 'music', [26, 302]).genres, [302, 26]);
  assert.ok(inEveryGenre(filedAs('music', [302, 26]), [MUSIC, 26]));
  const mostlyQortal = filedAs('video', [26, MUSIC]);
  assert.equal(filedKind(mostlyQortal), 'video');
  assert.deepEqual(chosenGenres(mostlyQortal), [26, MUSIC]);
});

test('a search for Music with another category finds the kinds of music too', () => {
  const d = written(filedAs('music', [302, 26])).description;
  const ask = genreSearches([MUSIC, 26]);
  assert.ok(
    ask.some(
      (q) =>
        (!q.description || d.includes(q.description)) &&
        q.keywords.some((k) => d.includes(k))
    )
  );
  assert.ok(genreKeywords(MUSIC).length < 6, 'no word for each kind');
});

test('a podcast: its topic for the older apps, and that it is one', () => {
  const v = filedAs('podcast', [...video('Science', 'Health'), INTERVIEW]);
  const { doc, description } = written(v);
  assert.deepEqual(doc, {
    category: 12,
    subcategory: '',
    genres: [12, 13, INTERVIEW],
  });
  assert.equal(
    description,
    '**category:12;subcategory:;category:13;g:.12.13.507.;code:Ab1cD**Some words'
  );
  assert.ok(oldFilter(description, 12) && oldFilter(description, 13));
  assert.ok(!oldFilter(description, 5), 'not a Lifestyle video');
  for (const one of [12, 13, INTERVIEW]) assert.ok(nodeFinds(description, one));
  const back = readBack({ doc, description });
  assert.equal(filedKind(back), 'podcast');
  assert.deepEqual(chosenGenres(back), [12, 13]);
});

test('a podcast about nothing in the list is only that', () => {
  const v = filedAs('podcast', []);
  assert.deepEqual(v.genres, [PODCAST]);
  // Lifestyle for the older apps, as every form of a video without anything else.
  assert.equal(v.category, 5);
  assert.equal(filedKind(readBack(written(v))), 'podcast');
});

test('topics leave a place for what it is', () => {
  const topics = video('Science', 'Health', 'History', 'Comedy');
  const one = filedAs('podcast', topics);
  assert.deepEqual(one.genres, [...topics.slice(0, 3), PODCAST]);
  const both = filedWith(one, 'podcast', chosenGenres(one).slice(0, 2), [
    PODCAST,
    INTERVIEW,
  ]);
  assert.deepEqual(both.genres, [...topics.slice(0, 2), PODCAST, INTERVIEW]);
  assert.equal(new Set(genresFor('podcast')).size, PODCAST_TOPICS.length);
  // Music as the topic of a podcast is a podcast.
  assert.equal(filedKind(filedAs('podcast', [MUSIC])), 'podcast');
});

test('the most that fits in a QDN description: every code, and the text cut', () => {
  const text = 'ż'.repeat(300);
  const most = [
    filedAs('music', music('Rock', 'Blues', 'New Age & Meditation', 'Other')),
    filedAs('podcast', [...video('News', 'Technology', 'Philosophy')]),
    filedAs('podcast', [
      ...video('Finance', 'Personal Development'),
      PODCAST,
      INTERVIEW,
    ]),
  ];
  for (const v of most) {
    const out = written(v, text);
    assert.ok(new TextEncoder().encode(out.description).length <= 240);
    assert.match(out.description, /code:Ab1cD\*\*ż{20}/);
    assert.deepEqual(readBack(out).genres, v.genres);
  }
});

test('an app from before reads a music video: Music, without what it does not know', () => {
  // It keeps only the genres of its own list: none are left, so the old fields count.
  const { doc } = written(filedAs('music', music('Rock')));
  const known = doc.genres.filter((x) => VIDEO_GENRES.some((g) => g.id === x));
  const seen = { ...doc, genres: known };
  assert.equal(exactGenres(seen), null);
  assert.deepEqual(
    genreTags(filedFrom(seen)).map((x) => x.name),
    ['Music']
  );
});
