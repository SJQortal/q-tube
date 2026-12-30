// What goes along when a publish window becomes another kind (src/qt/components/publish/kindChange.ts).
//
// Run: node --experimental-strip-types --no-warnings --test scripts/test-publish-kinds.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changeFilings,
  changeKind,
  emptyDraft,
  filedOn,
  hasOwnDetails,
  isVideoKind,
  openFilings,
  publishKindAt,
  typedOnly,
  withoutFiles,
  withoutName,
} from '../src/qt/components/publish/kindChange.ts';
import {
  chosenGenres,
  exactGenres,
  filedAs,
  filedBy,
  filedFromHeader,
  filedKind,
  filedWith,
  GENRES_MAX,
  genresFor,
  headerCodes,
  INTERVIEW,
  isMusicFiled,
  isTalkFiled,
  kindWith,
  MUSIC,
  pickedGenres,
  PODCAST,
  qdnDescription,
  sameFiling,
  talkOf,
} from '../src/qt/lib/genres.ts';

const id = (kind, name) => genresFor(kind).find((g) => g.name === name).id;
const file = (name) => ({ name, size: 10, lastModified: 1 });
const A = file('Night Walk.mp4'),
  B = file('Silo S01E02.mp4');
const video = (files, names = [], more = {}) => ({
  kind: 'video',
  name: 'Me',
  openGenres: false,
  videos: files.map((f) => ({
    file: f,
    title: f.name.replace('.mp4', ''),
    description: '',
    cover: `cover of ${f.name}`,
    ...more,
  })),
  form: {
    items: files.map((f) => ({ file: f })),
    filings: {
      video: filedAs(
        'video',
        names.map((n) => id('video', n))
      ),
    },
    playlist: 'none',
    owner: 'Me',
    plTitle: '',
    plDesc: '',
  },
});
const title = (kind, draft, more = {}) => ({
  kind,
  name: 'Me',
  openGenres: false,
  form: { draft, answered: true },
  ...more,
});

test('a video becomes a movie with its file, title, description, picture and the genres movies have', () => {
  const f = changeKind(
    null,
    {
      ...video([A], ['Comedy', 'Qortal']),
      videos: [
        { file: A, title: 'Night Walk', description: 'In town', cover: 'c' },
      ],
    },
    'movie'
  );
  const d = f.movie.draft;
  assert.equal(d.file, A);
  assert.deepEqual(
    [d.title, d.description, d.coverImage],
    ['Night Walk', 'In town', 'c']
  );
  assert.deepEqual(
    d.genres,
    genresFor('movie').some((g) => g.name === 'Comedy') &&
      genresFor('video').some((g) => g.name === 'Comedy')
      ? [id('movie', 'Comedy')]
      : undefined
  );
});

test('and back: the title typed as a movie, the file, and the categories only videos have', () => {
  const start = video([A], ['Qortal']);
  const movie = changeKind(null, start, 'movie');
  const back = changeKind(
    movie,
    title('movie', { ...movie.movie.draft, title: 'Night Walk 2' }),
    'video'
  );
  assert.deepEqual(
    back.videos.map((v) => [v.file, v.title]),
    [[A, 'Night Walk 2']]
  );
  assert.deepEqual(
    back.video.filings.video.genres,
    start.form.filings.video.genres
  );
  assert.equal(back.video.items[0].file, A);
});

test('genres picked in between go along instead', () => {
  const movie = changeKind(null, video([A], ['Qortal']), 'movie');
  const comedy = id('movie', 'Comedy');
  const back = changeKind(
    movie,
    title('movie', { ...movie.movie.draft, genres: [comedy] }),
    'video'
  );
  assert.deepEqual(
    back.video.filings.video,
    filedOn('video', filedAs('movie', [comedy]))
  );
  assert.equal(
    pickedGenres(back.video.filings.video).includes(id('video', 'Qortal')),
    false
  );
});

test('several videos: a movie takes the first, and the others are still there', () => {
  const movie = changeKind(null, video([A, B]), 'movie');
  assert.equal(movie.movie.draft.file, A);
  const back = changeKind(movie, title('movie', movie.movie.draft), 'video');
  assert.deepEqual(
    back.videos.map((v) => v.file),
    [A, B]
  );
  const series = changeKind(movie, title('movie', movie.movie.draft), 'series');
  assert.deepEqual(
    series.videos.map((v) => v.file),
    [A, B]
  );
});

test('episodes in their own order are videos in the order they were picked', () => {
  const series = changeKind(null, video([A, B]), 'series');
  const C = file('Added.mp4');
  const back = changeKind(
    series,
    title('series', {
      ...series.series.draft,
      episodes: [B, C, A].map((f) => ({ file: f })),
    }),
    'video'
  );
  assert.deepEqual(
    back.videos.map((v) => v.file),
    [A, B, C]
  );
});

test('a file taken off the movie is not back, one added instead is', () => {
  const movie = changeKind(null, video([A, B]), 'movie');
  assert.deepEqual(
    changeKind(
      movie,
      title('movie', { ...movie.movie.draft, file: undefined }),
      'video'
    ).videos.map((v) => v.file),
    [B]
  );
  const C = file('Other.mp4');
  const back = changeKind(
    movie,
    title('movie', { ...movie.movie.draft, file: C, title: 'Other' }),
    'video'
  );
  assert.deepEqual(
    back.videos.map((v) => [v.file, v.title, v.cover]),
    [
      [C, 'Other', null],
      [B, 'Silo S01E02', 'cover of Silo S01E02.mp4'],
    ]
  );
});

test('a movie and a series share the year, cast, trailer, poster and description, not a joined series', () => {
  const credits = [{ displayName: 'Ann', role: 'actor' }];
  const d = {
    ...emptyDraft('movie'),
    title: 'Silo',
    description: 'Deep',
    year: 2023,
    credits,
    coverImage: 'p',
    collection: { ref: {}, title: 'x' },
  };
  const series = changeKind(null, title('movie', d), 'series').series.draft;
  assert.deepEqual(
    [
      series.kind,
      series.category,
      series.title,
      series.description,
      series.year,
      series.credits,
      series.coverImage,
      series.collection,
    ],
    ['series', 2, 'Silo', 'Deep', 2023, credits, 'p', undefined]
  );
  const joined = {
    ...series,
    addTo: { ref: { name: 'Me', identifier: 'i' }, title: 'Dark' },
    title: 'Dark',
    year: 2017,
  };
  const first = changeKind(null, title('movie', d), 'series');
  const again = changeKind(first, title('series', joined), 'movie').movie.draft;
  assert.deepEqual(
    [again.title, again.year, again.collection?.title],
    ['Silo', 2023, 'x']
  );
});

test('a poster chosen for the movie stays, the video’s own picture follows the video', () => {
  const movie = changeKind(null, video([A]), 'movie');
  const video2 = changeKind(movie, title('movie', movie.movie.draft), 'video');
  assert.equal(
    changeKind(video2, video([A], [], { cover: 'new' }), 'movie').movie.draft
      .coverImage,
    'new'
  );
  const own = changeKind(
    movie,
    title('movie', { ...movie.movie.draft, coverImage: 'poster' }),
    'video'
  );
  assert.equal(
    changeKind(own, video([A], [], { cover: 'new' }), 'movie').movie.draft
      .coverImage,
    'poster'
  );
});

test('a playlist belongs to one name: under another it is not kept', () => {
  const v = video([A]);
  v.form.playlist = 'pl1';
  const movie = changeKind(null, v, 'movie');
  assert.equal(
    changeKind(movie, title('movie', movie.movie.draft), 'video').video
      .playlist,
    'pl1'
  );
  assert.equal(
    changeKind(
      movie,
      { ...title('movie', movie.movie.draft), name: 'Other' },
      'video'
    ).video.playlist,
    'none'
  );
});

test('after a publish nothing goes along but the name', () => {
  const movie = changeKind(null, video([A]), 'movie');
  assert.deepEqual(
    changeKind(movie, { kind: null, name: 'Me', openGenres: false }, 'video'),
    { name: 'Me', openGenres: false, videos: [] }
  );
});

test('only what does not go along is worth a kept draft', () => {
  const v = video([A]).videos;
  assert.equal(
    hasOwnDetails(
      { ...emptyDraft('movie'), title: 'x', coverImage: v[0].cover },
      v
    ),
    false
  );
  assert.equal(hasOwnDetails({ ...emptyDraft('movie'), year: 1999 }, v), true);
  assert.equal(
    hasOwnDetails({ ...emptyDraft('movie'), coverImage: 'poster' }, v),
    true
  );
});

test('what the app filled in by itself does not count as typed', () => {
  const byFile = (d, f) => d.title === f.name.replace(/\.mp4$/, '');
  const made = {
    file: A,
    title: 'a',
    description: '',
    cover: 'c',
    made: { title: true, cover: true },
  };
  const draft = {
    ...emptyDraft('movie'),
    file: A,
    title: 'a',
    coverImage: 'c',
  };
  const none = typedOnly(draft, [made], () => false);
  assert.equal(none.title, '');
  assert.equal(none.coverImage, undefined);
  // The file's own name, picked in this window.
  const named = {
    ...draft,
    title: A.name.replace(/\.mp4$/, ''),
    coverImage: undefined,
  };
  assert.equal(typedOnly(named, [], byFile).title, '');
  // Typed or chosen by the publisher: kept.
  const mine = typedOnly(
    { ...draft, title: 'My film', coverImage: 'poster' },
    [made],
    byFile
  );
  assert.equal(mine.title, 'My film');
  assert.equal(mine.coverImage, 'poster');
  const chosen = typedOnly(
    draft,
    [{ ...made, made: { title: false, cover: false } }],
    () => false
  );
  assert.equal(chosen.title, 'a');
  assert.equal(chosen.coverImage, 'c');
});

test('a title changed in the movie window counts as typed from then on', () => {
  const first = changeKind(
    null,
    {
      kind: 'video',
      name: 'me',
      openGenres: false,
      videos: [
        {
          file: A,
          title: 'a',
          description: '',
          cover: 'c',
          made: { title: true, cover: true },
        },
      ],
      form: {
        items: [],
        filings: {},
        playlist: 'none',
        owner: 'me',
        plTitle: '',
        plDesc: '',
      },
    },
    'movie'
  );
  const back = changeKind(
    first,
    {
      kind: 'movie',
      name: 'me',
      openGenres: false,
      form: {
        draft: { ...first.movie.draft, title: 'Better' },
        answered: true,
      },
    },
    'video'
  );
  assert.deepEqual(back.videos[0].made, { title: false, cover: true });
});

test('videos that are not episodes yet when the TV Series window is left still go along', () => {
  const series = changeKind(null, video([A, B]), 'series');
  const left = title('series', series.series.draft, { waiting: true });
  assert.deepEqual(
    changeKind(series, left, 'video').videos.map((v) => v.file),
    [A, B]
  );
  assert.equal(changeKind(series, left, 'movie').movie.draft.file, A);
});

test('texts a video cannot take are worth a kept draft', () => {
  const v = video([A]).videos;
  const movie = { ...emptyDraft('movie'), title: 'My film' };
  assert.equal(hasOwnDetails(movie, [], 'video'), true);
  assert.equal(hasOwnDetails(movie, [], 'series'), false);
  assert.equal(hasOwnDetails({ ...movie, file: A }, v, 'video'), false);
  const series = { ...emptyDraft('series'), title: 'Silo' };
  assert.equal(hasOwnDetails(series, v, 'video'), true);
  assert.equal(
    hasOwnDetails(series, v, 'video', { ...series, title: '' }),
    false
  );
  const same = [{ ...v[0], description: 'In town' }];
  assert.equal(
    hasOwnDetails(
      { ...emptyDraft('series'), description: 'In town' },
      same,
      'video'
    ),
    false
  );
});

test('a category stays when the genres picked in between do not exist for videos', () => {
  const gaming = filedAs('video', [id('video', 'Gaming')]);
  const drama = filedAs('movie', [id('movie', 'Drama')]);
  assert.deepEqual(filedOn('video', drama, gaming), gaming);
  // Taken off on purpose: none.
  const none = filedAs('movie', []);
  const comedy = filedAs('video', [id('video', 'Comedy')]);
  assert.deepEqual(pickedGenres(filedOn('video', none, comedy)), []);
});

test('a draft answered as one name is not answered for another', () => {
  const movie = title('movie', { ...emptyDraft('movie'), title: 'x' });
  const now = changeKind(null, movie, 'video');
  assert.equal(changeKind(now, video([A]), 'movie').movie.answered, true);
  const other = { ...video([A]), name: 'Other' };
  assert.equal(changeKind(now, other, 'movie').movie.answered, false);
});

test("only a title from a file's name may be shortened to its series", () => {
  const film = (fileTitle) => ({
    kind: 'movie',
    name: 'Me',
    openGenres: false,
    form: {
      draft: { ...emptyDraft('movie'), title: 'Babylon 5', file: A },
      answered: true,
      fileTitle,
    },
  });
  assert.equal(changeKind(null, film(false), 'series').series.fileTitle, false);
  assert.equal(changeKind(null, film(true), 'series').series.fileTitle, true);
});

// ------------------------------------------------------------ Music and Podcast

const names = (v) => chosenGenres(v).map((x) => nameOf(filedKind(v), x));
const nameOf = (kind, x) => genresFor(kind).find((g) => g.id === x)?.name;
const as = (kind, ...picked) =>
  filedAs(
    kind,
    picked.map((n) => id(kind, n))
  );

test('Video, Music and Podcast are one window: each has its own categories back', () => {
  const start = { video: as('video', 'Qortal', 'Tutorial') };
  const music = changeFilings(start, 'video', 'music');
  assert.deepEqual(music.music.genres, [MUSIC], 'plain Music, nothing picked');
  const rock = { ...music, music: as('music', 'Rock', 'Blues') };
  const talk = changeFilings(rock, 'music', 'podcast');
  assert.deepEqual(names(talk.podcast), ['Music'], 'a podcast about music');
  const more = { ...talk, podcast: as('podcast', 'Music', 'History') };
  const back = changeFilings(more, 'podcast', 'music');
  assert.deepEqual(names(back.music), ['Rock', 'Blues']);
  assert.deepEqual(names(changeFilings(back, 'music', 'podcast').podcast), [
    'Music',
    'History',
  ]);
  const first = changeFilings(back, 'music', 'video');
  assert.deepEqual(names(first.video), ['Qortal', 'Tutorial']);
});

test('what a video is about goes along to a podcast, and back', () => {
  const start = { video: as('video', 'Science', 'Tutorial') };
  const talk = changeFilings(start, 'video', 'podcast');
  assert.deepEqual(talk.podcast.genres, [id('video', 'Science'), PODCAST]);
  assert.deepEqual(
    changeFilings(talk, 'podcast', 'video').video,
    start.video,
    'the tutorial it was as well'
  );
  const other = {
    ...talk,
    podcast: filedAs('podcast', [id('video', 'Health'), INTERVIEW]),
  };
  assert.deepEqual(names(changeFilings(other, 'podcast', 'video').video), [
    'Health',
  ]);
});

test('nothing picked says nothing about another kind', () => {
  const music = { music: filedAs('music', []) };
  assert.deepEqual(changeFilings(music, 'music', 'video').video.genres, []);
  assert.deepEqual(changeFilings(music, 'music', 'podcast').podcast.genres, [
    PODCAST,
  ]);
  assert.deepEqual(filedOn('movie', music.music).genres, []);
  assert.deepEqual(names(filedOn('movie', as('music', 'Rock', 'Punk'))), [
    'Music',
  ]);
});

test('what was picked for that kind the last time is there, unless something goes along', () => {
  const last = filedAs('podcast', [id('video', 'News'), INTERVIEW]);
  const none = { video: filedAs('video', []) };
  assert.deepEqual(
    changeFilings(none, 'video', 'podcast', last).podcast.genres,
    last.genres
  );
  const comedy = { video: as('video', 'Comedy') };
  assert.deepEqual(
    changeFilings(comedy, 'video', 'podcast', last).podcast.genres,
    [id('video', 'Comedy'), INTERVIEW]
  );
  const rock = as('music', 'Rock');
  assert.deepEqual(
    changeFilings(comedy, 'video', 'music', rock).music.genres,
    rock.genres
  );
});

test('chosen by a category of that kind: it has that one', () => {
  const from = { video: as('video', 'Comedy') };
  const by = (to, x) => filedBy(changeFilings(from, 'video', to)[to], x).genres;
  const techno = id('music', 'Techno');
  assert.deepEqual(by('music', techno), [techno]);
  assert.deepEqual(by('music', MUSIC), [MUSIC]);
  assert.deepEqual(by('podcast', INTERVIEW), [
    id('video', 'Comedy'),
    INTERVIEW,
  ]);
});

test('a movie becomes music with its file, and music a movie with its title', () => {
  const start = {
    ...video([A]),
    kind: 'music',
  };
  start.form.filings = { music: as('music', 'Rock') };
  const movie = changeKind(null, start, 'movie');
  assert.equal(movie.movie.draft.file, A);
  assert.deepEqual(movie.movie.draft.genres, [id('movie', 'Music')]);
  const back = changeKind(movie, title('movie', movie.movie.draft), 'music');
  assert.deepEqual(back.video.filings.music, start.form.filings.music);
  assert.deepEqual(
    back.videos.map((v) => v.file),
    [A]
  );
  const talk = changeKind(movie, title('movie', movie.movie.draft), 'podcast');
  assert.equal(filedKind(talk.video.filings.podcast), 'podcast');
  assert.deepEqual(talk.video.filings.music, start.form.filings.music);
});

test('Publish starts with what the page is about', () => {
  for (const [path, kind] of [
    ['/', 'video'],
    ['/music', 'music'],
    ['/music/videos/rock', 'music'],
    ['/musicals', 'video'],
    ['/podcasts', 'podcast'],
    ['/podcasts/topic/12', 'podcast'],
    ['/channel/music', 'video'],
  ])
    assert.equal(publishKindAt(path), kind, path);
});

test('a podcast about music is a talk, and a music video is none', () => {
  const nothing = { category: null, subcategory: null, genres: null };
  assert.ok(isTalkFiled(filedAs('podcast', [MUSIC, PODCAST])));
  assert.ok(isTalkFiled(filedAs('podcast', [MUSIC, INTERVIEW])));
  assert.ok(!isTalkFiled(filedAs('music', [302])));
  assert.ok(!isTalkFiled({ ...nothing, category: MUSIC }));
  // And only the music video is in Music.
  assert.ok(isMusicFiled({ ...nothing, category: MUSIC }));
  assert.ok(isMusicFiled(filedAs('music', [302])));
  assert.ok(!isMusicFiled(filedAs('podcast', [MUSIC, PODCAST])));
  assert.ok(!isMusicFiled(nothing));
});

// ------------------------------------------------------------ one window from its opening to Publish

/**
 * A publish window as the user goes through it. `last`: what was picked for each kind of video before
 * this window. `v` is how it would be published now.
 */
function openWindow(kind, last = {}) {
  let forms = null;
  let filings = openFilings(null, kind, last[kind] ?? filedAs(kind, []));
  let draft = null;
  const w = {
    get kind() {
      return kind;
    },
    get v() {
      if (isVideoKind(kind)) return filings[kind];
      return filedAs(kind, draft.genres ?? []);
    },
    /** Everything there, by its name: what it is about, and Interview or Podcast. */
    get says() {
      const talk = kind === 'podcast' ? talkOf(w.v) : [];
      return [
        ...names(w.v),
        ...talk.map((x) => (x === INTERVIEW ? 'Interview' : 'Podcast')),
      ].join(' ');
    },
    pick(genres, talk) {
      if (isVideoKind(kind))
        filings = { ...filings, [kind]: filedWith(w.v, kind, genres, talk) };
      else draft = { ...draft, genres: [...genres] };
      return w;
    },
    choose: (...list) => w.pick(list.map((n) => id(kind, n))),
    /** `by`: picked in the list of a video. */
    to(next, by) {
      if (next === kind) return w;
      const prefs = last[next] ?? filedAs(next, []);
      if (isVideoKind(kind) && isVideoKind(next)) {
        filings = changeFilings(filings, kind, next, prefs, by);
        kind = next;
        return w;
      }
      const more = { items: [], playlist: 'none', owner: 'Me' };
      const form = isVideoKind(kind)
        ? { filings, plTitle: '', plDesc: '', ...more }
        : { draft, answered: true };
      const left = { kind, name: 'Me', openGenres: false, videos: [], form };
      if (!isVideoKind(kind)) delete left.videos;
      forms = changeKind(forms, left, next);
      kind = next;
      if (isVideoKind(kind)) filings = openFilings(forms, kind, prefs);
      else draft = forms[kind].draft;
      return w;
    },
  };
  return w;
}

test('a look at another kind changes nothing: an Interview is still one, plain Music still plain', () => {
  const last = {
    podcast: filedAs('podcast', [id('video', 'Science'), PODCAST]),
    music: as('music', 'Techno'),
  };
  for (const other of ['series', 'movie', 'video', 'music']) {
    const talk = openWindow('podcast', last).pick([], [INTERVIEW]);
    assert.equal(talk.to(other).to('podcast').says, 'Interview', other);
  }
  for (const other of ['movie', 'series', 'video', 'podcast']) {
    const music = openWindow('music', last);
    assert.equal(music.says, 'Techno');
    assert.deepEqual(music.pick([]).to(other).to('music').v.genres, [MUSIC]);
  }
  const none = openWindow('video', { video: as('video', 'Comedy') }).pick([]);
  assert.equal(none.to('movie').to('video').says, '');
});

test('what was picked the last time fills a kind that nothing was picked for, after a movie too', () => {
  const last = {
    video: as('video', 'Gaming'),
    podcast: filedAs('podcast', [id('video', 'Science'), INTERVIEW]),
    music: as('music', 'Techno'),
  };
  const w = openWindow('video');
  assert.equal(w.to('movie').to('podcast').says, 'Podcast');
  const v = openWindow('video', last).pick([]);
  assert.equal(v.to('movie').to('podcast').says, 'Science Interview');
  assert.equal(v.to('series').to('music').says, 'Techno');
  // Something picked in this window counts for more, however far back.
  const talk = openWindow('podcast', last).choose('Politics');
  assert.equal(talk.to('music').says, 'Techno');
  assert.equal(talk.to('video').says, 'Politics');
  // And the last time never takes the place of what was picked here.
  const vlog = openWindow('video', last).choose('Vlog');
  assert.equal(vlog.to('podcast').says, 'Science Interview');
  assert.equal(vlog.to('video').says, 'Vlog');
});

test('picked in the list of a video: that one, and nothing from the last time', () => {
  const last = {
    music: as('music', 'Rock', 'Blues'),
    podcast: filedAs('podcast', [id('video', 'Science'), PODCAST]),
  };
  const techno = id('music', 'Techno');
  const w = () => openWindow('video', last);
  assert.equal(w().to('music', techno).says, 'Techno');
  assert.equal(w().to('music', MUSIC).says, '');
  assert.equal(w().to('podcast', INTERVIEW).says, 'Interview');
  assert.equal(w().choose('News').to('podcast', PODCAST).says, 'News Podcast');
  // Seen before, but not picked.
  assert.equal(w().to('music').to('video').to('music', techno).says, 'Techno');
  // What was picked in this window stays, behind it.
  const jazz = w().to('music').choose('Jazz', 'Folk & Songwriters');
  assert.equal(
    jazz.to('video').to('music', techno).says,
    'Techno Jazz Folk & Songwriters'
  );
  const full = w().to('music').choose('Jazz', 'Rock', 'Punk', 'Pop');
  assert.equal(
    full.to('video').to('music', techno).says,
    'Techno Jazz Rock Punk'
  );
});

test('a kind without genres on the way loses none, one where they were taken off does', () => {
  const talk = openWindow('podcast').choose('Politics');
  assert.equal(talk.to('movie').says, '');
  assert.equal(talk.to('video').says, 'Politics');
  assert.equal(talk.to('podcast').says, 'Politics Podcast');
  const video = openWindow('video').choose('Politics');
  assert.equal(video.to('movie').to('podcast').says, 'Politics Podcast');
  assert.equal(video.to('video').says, 'Politics');
  const show = openWindow('video').choose('Comedy').to('series');
  assert.equal(show.says, 'Comedy');
  assert.equal(show.pick([]).to('video').says, '');
  // Changed there, it goes along; what stands there from before does not.
  const more = openWindow('video').choose('Science', 'Tutorial').to('podcast');
  assert.equal(more.says, 'Science Podcast');
  assert.equal(
    more.choose('Science', 'Health').to('video').says,
    'Science Health'
  );
});

test('a draft with a genre from before that is two now still asks which after a look elsewhere', () => {
  const draft = { ...emptyDraft('movie'), subcategory: 104 };
  const talk = changeKind(null, title('movie', draft), 'podcast');
  const left = { ...video([]), kind: 'podcast' };
  left.form.filings = openFilings(talk, 'podcast', filedAs('podcast', []));
  assert.equal(changeKind(talk, left, 'movie').movie.draft.subcategory, 104);
});

test('the genres of a series that episodes join are not picked for the videos', () => {
  const start = openFilings(null, 'video', as('video', 'Qortal'));
  const from = { ...video([A]), form: { ...video([A]).form, filings: start } };
  const series = changeKind(null, from, 'series');
  const joined = {
    ...series.series.draft,
    addTo: { ref: { name: 'Me', identifier: 'i' }, title: 'Dark' },
    genres: [id('series', 'Comedy')],
  };
  const back = changeKind(series, title('series', joined), 'video');
  assert.deepEqual(names(back.video.filings.video), ['Qortal']);
});

test('1500 ways through the window: never a wrong kind, nothing nobody picked, nothing lost by looking', () => {
  // The same ones each time.
  let seed = 20261226;
  const below = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >> 8) % n;
  };
  const any = (list) => list[below(list.length)];
  const KINDS = ['video', 'movie', 'series', 'music', 'podcast'];
  const some = (kind) =>
    Array.from({ length: below(4) }, () => any(genresFor(kind)).id);
  const own = (kind) => {
    const v = filedAs(kind, [...new Set(some(kind))]);
    return filedKind(v) === kind ? v : filedAs(kind, []);
  };
  for (let run = 0; run < 1500; run++) {
    const last = Object.fromEntries(
      ['video', 'music', 'podcast'].map((k) => [
        k,
        below(2) ? own(k) : filedAs(k, []),
      ])
    );
    const w = openWindow(any(['video', 'music', 'podcast']), last);
    const path = [w.kind];
    /** By name: what was picked here, and what the last time says. */
    const picked = new Set();
    const known = Object.values(last).flatMap(names);
    for (let i = 0; i < 8; i++) {
      const at = () => `${JSON.stringify(last)} ${path.join(' > ')}`;
      const max = GENRES_MAX - (w.kind === 'podcast' ? talkOf(w.v).length : 0);
      const now = chosenGenres(w.v, w.kind);
      const act = below(5);
      if (act < 2) {
        const g = any(genresFor(w.kind)).id;
        const by = w.kind === 'video' && kindWith(g);
        if (now.includes(g)) w.pick(now.filter((x) => x !== g));
        else if (by) {
          w.to(by, g);
          assert.ok(pickedGenres(w.v).includes(g), at());
        } else if (now.length < max) {
          w.pick([...now, g]);
          picked.add(nameOf(w.kind, g));
        }
        path.push(`pick ${g}`);
      } else if (act === 2 && w.kind === 'podcast') {
        w.pick(now, [any([PODCAST, INTERVIEW])]);
        path.push('talk');
      } else {
        // A look at one or two others, and back.
        const before = { v: w.v, kind: w.kind };
        const others = [any(KINDS), any(KINDS)].slice(below(2));
        others.forEach((k) => w.to(k));
        path.push(...others);
        if (below(2)) {
          w.to(before.kind);
          path.push(before.kind);
          assert.ok(sameFiling(w.v, before.v), `${at()}: ${w.says}`);
        }
      }
      // What is published, and how QDN lists it.
      const { v, kind } = w;
      if (v.category == null) assert.equal(kind, 'video', at());
      else assert.equal(filedKind(v), kind, at());
      assert.ok((v.genres?.length ?? 0) <= GENRES_MAX, at());
      for (const name of names(v))
        assert.ok(
          picked.has(name) || known.includes(name) || name === 'Music',
          `${at()}: ${name}`
        );
      const listed = qdnDescription(
        `${headerCodes(v)}code:Ab1cD`,
        'words '.repeat(9)
      );
      assert.ok(listed.length <= 240, at());
      assert.deepEqual(
        filedFromHeader(listed).genres ?? [],
        exactGenres(v) ?? [],
        at()
      );
    }
  }
});

const share = (more = {}) => ({
  on: true,
  mode: 'all',
  titles: { all: 'Typed' },
  collection: 'new',
  collectionTitle: '',
  newTitle: 'Road songs',
  picked: true,
  ...more,
});

test('what was chosen for Q-Share is back after a movie', () => {
  const left = video([A]);
  left.form.share = share();
  const movie = changeKind(null, left, 'movie');
  const back = changeKind(movie, title('movie', movie.movie.draft), 'video');
  assert.deepEqual(back.video.share, share());
  // As another kind of video too.
  const music = changeKind(movie, title('movie', movie.movie.draft), 'music');
  assert.deepEqual(music.video.share, share());
  // Nothing chosen: nothing goes along, and each kind has its own of the last time.
  const plain = changeKind(null, video([A]), 'movie');
  assert.equal(
    'share' in changeKind(plain, title('movie', plain.movie.draft), 'video').video,
    false
  );
});

test("a Q-Share collection of one name is not another's", () => {
  const left = video([A]);
  left.form.share = share({ collection: 'c1', collectionTitle: 'Mine' });
  const movie = changeKind(null, left, 'movie');
  const same = changeKind(movie, title('movie', movie.movie.draft), 'video');
  assert.equal(same.video.share.collection, 'c1');
  const other = changeKind(
    movie,
    title('movie', movie.movie.draft, { name: 'Other' }),
    'video'
  );
  assert.equal(other.video.share.collection, 'none');
  assert.equal(other.video.share.collectionTitle, '');
  assert.equal(other.video.share.on, true);
});

test('after another name was picked the one it came with does not come back', () => {
  const forms = changeKind(null, video([A]), 'movie');
  assert.equal(forms.name, 'Me');
  assert.equal(withoutName(forms).name, null);
  assert.deepEqual(withoutName(forms).videos, forms.videos);
  assert.equal(withoutName(null), null);
});

test('the window that links a video leaves the picked files behind, not a movie that was begun', () => {
  const movie = changeKind(null, video([A]), 'movie');
  const draft = { ...movie.movie.draft, year: 1998 };
  const forms = changeKind(movie, title('movie', draft), 'video');
  assert.equal(forms.videos.length, 1);
  const left = withoutFiles(forms);
  assert.deepEqual(left.videos, []);
  assert.deepEqual(left.video.items, []);
  assert.equal(left.name, 'Me');
  assert.equal(left.movie.draft.year, 1998);
  assert.equal(withoutFiles(null), null);
});
