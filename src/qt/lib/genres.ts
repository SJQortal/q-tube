// What a title is about: the genres of movies and of TV series, and the categories of videos. Each
// is one idea, and a title has up to GENRES_MAX of them, the main one first.
//
// How they are published. Q-Tube, Subscreen and LinQ know one `category` and one `subcategory`,
// many of them two ideas in one ("Fantasy & Science Fiction"). Both stay, filled in with the old
// code of the main genre, so those apps show the title as ever. The exact list is `genres` in the
// document, and in the QDN description, which lists are made from:
//
//   **category:1;subcategory:104;category:1;subcategory:101;g:.133.121.;code:abcde**…
//
// The old codes of the further genres follow the main ones: a search for any of them, as the older
// apps make it, finds the title too. `g:` has the exact ones, each between dots.
//
// Music and podcasts are videos with categories of their own (FiledKind). A music video is filed
// under Music (3) with its kinds of music as the exact ones, a podcast under its topic:
//
//   **category:3;subcategory:;g:.302.303.;code:abcde**…      Rock and Metal
//   **category:12;subcategory:;g:.12.506.;code:abcde**…      a podcast about Science
//
// A title published before has no `g:`. It shows under every part of its old genre ("Fantasy" and
// "Sci-Fi"), and by its old name, until its owner picks the ones that fit.
//
// Plain data and functions (no page, no node): scripts/test-genres.mjs.
import type { CategoryIconName } from './categoryArt';
import { msg, t, tn, tr, type Phrase } from './i18n.ts';

/** Genres (or categories) a title can have. */
export const GENRES_MAX = 4;

export const MOVIES = 1;
export const MUSIC = 3;
export const SERIES = 2;
export const QORTAL = 26;
/** Forms of a video: a podcast is about something too, one of PODCAST_TOPICS. */
export const PODCAST = 506;
export const INTERVIEW = 507;

/** The filter for titles published without a genre. */
export const NO_GENRE = 0;

export type GenreKind = 'video' | 'movie' | 'series';
/** The kinds of videos that have categories of their own. */
export type VideoKind = 'video' | 'music' | 'podcast';
/** What a title is published as. */
export type FiledKind = VideoKind | GenreKind;

export interface Genre {
  id: number;
  /** In English, to compare and to look for; shown with genreName(). */
  name: string;
  icon: CategoryIconName;
  /** The category and subcategory older apps know it by. */
  old: readonly [category: number, subcategory: number | null];
  /** Other words people look for it with. */
  words?: string;
  /** What kind of video it is (a podcast), not what it is about: never the main one for older apps. */
  form?: boolean;
  /** Part of this category too: Space videos show under Science. */
  within?: number;
}

const g = (
  id: number,
  name: string,
  icon: CategoryIconName,
  old: Genre['old'],
  words?: string,
  more?: Pick<Genre, 'form' | 'within'>
): Genre => ({ id, name, icon, old, words, ...more });

// Movies are 1xx, series 2xx: the same genre has the same last two digits in both. The ids up to
// 116 and 216 are Q-Tube's own, for those that always were one idea.
export const MOVIE_GENRES: readonly Genre[] = [
  g(120, 'Action', 'action', [1, 101], 'fights martial arts superhero'),
  g(121, msg('Adventure'), 'adventure', [1, 101], 'quest journey'),
  g(107, msg('Animation'), 'animation', [1, 107], 'animated cartoon'),
  g(122, msg('Anime'), 'anime', [1, 107], 'manga japanese animation'),
  g(123, msg('Biography'), 'biography', [1, 115], 'biopic life'),
  g(102, msg('Comedy'), 'comedy', [1, 102], 'funny humor'),
  g(124, msg('Crime'), 'crime', [1, 110], 'gangster police heist detective'),
  g(106, msg('Documentary'), 'documentary', [1, 106], 'docu documentaries'),
  g(103, msg('Drama'), 'drama', [1, 103]),
  g(125, msg('Family'), 'family', [1, 108]),
  g(126, msg('Fantasy'), 'fantasy', [1, 104], 'magic myth fairy tale'),
  g(127, 'History', 'history', [1, 111], 'historical period'),
  g(128, msg('Horror'), 'horror', [1, 105], 'scary slasher zombie'),
  g(129, msg('Kids'), 'kids', [1, 108], 'children'),
  g(130, msg('Music'), 'music', [1, 112], 'concert band'),
  g(131, msg('Musical'), 'musical', [1, 112], 'songs dance'),
  g(132, msg('Mystery'), 'mystery', [1, 110], 'whodunit detective'),
  g(109, msg('Romance'), 'romance', [1, 109], 'love'),
  g(
    133,
    msg('Sci-Fi'),
    'sciFi',
    [1, 104],
    'science fiction scifi space aliens future'
  ),
  g(134, msg('Sport'), 'sport', [1, 199], 'sports boxing racing football'),
  g(
    135,
    msg('Stand-Up'),
    'standUp',
    [1, 102],
    'standup comedy special comedian'
  ),
  g(136, msg('Thriller'), 'thriller', [1, 105], 'suspense'),
  g(137, msg('True Story'), 'trueStory', [1, 115], 'based on real events'),
  g(138, msg('War'), 'war', [1, 111], 'military battle'),
  g(139, 'Western', 'western', [1, 101], 'cowboy'),
  g(199, 'Other', 'other', [1, 199]),
];

export const SERIES_GENRES: readonly Genre[] = [
  g(220, 'Action', 'action', [2, 210], 'fights martial arts superhero'),
  g(221, msg('Adventure'), 'adventure', [2, 210], 'quest journey'),
  g(207, msg('Animation'), 'animation', [2, 207], 'animated cartoon cartoons'),
  g(222, msg('Anime'), 'anime', [2, 207], 'manga japanese animation'),
  g(213, msg('Anthology'), 'anthology', [2, 213], 'anthologies'),
  g(223, msg('Biography'), 'biography', [2, 209], 'life'),
  g(202, msg('Comedy'), 'comedy', [2, 202], 'funny humor comedies'),
  g(224, msg('Crime'), 'crime', [2, 206], 'gangster police detective'),
  g(
    204,
    msg('Documentary'),
    'documentary',
    [2, 204],
    'docuseries docu documentaries'
  ),
  g(201, msg('Drama'), 'drama', [2, 201], 'dramas'),
  g(225, msg('Family'), 'family', [2, 208]),
  g(226, msg('Fantasy'), 'fantasy', [2, 205], 'magic myth'),
  g(241, msg('Game Show'), 'gameShow', [2, 203], 'competition quiz contest'),
  g(209, 'History', 'history', [2, 209], 'historical period'),
  g(228, msg('Horror'), 'horror', [2, 211], 'scary zombie'),
  g(229, msg('Kids'), 'kids', [2, 208], 'children'),
  g(215, msg('Miniseries'), 'miniseries', [2, 215], 'limited series'),
  g(232, msg('Mystery'), 'mystery', [2, 206], 'whodunit detective'),
  g(240, 'Reality', 'reality', [2, 203], 'unscripted'),
  g(212, msg('Romance'), 'romance', [2, 212], 'love'),
  g(
    233,
    msg('Sci-Fi'),
    'sciFi',
    [2, 205],
    'science fiction scifi space aliens future'
  ),
  g(244, msg('Sitcom'), 'sitcom', [2, 202], 'situation comedy'),
  g(243, 'Soap', 'soap', [2, 201], 'soap opera telenovela'),
  g(234, msg('Sport'), 'sport', [2, 299], 'sports'),
  g(242, msg('Talk Show'), 'talkShow', [2, 203], 'late night talks'),
  g(236, msg('Thriller'), 'thriller', [2, 211], 'suspense'),
  g(238, msg('War'), 'war', [2, 209], 'military battle'),
  g(239, 'Western', 'western', [2, 210], 'cowboy'),
  g(299, 'Other', 'other', [2, 299]),
];

/**
 * The categories of videos, by what they have to do with each other. Those with an id up to 99 are
 * Q-Tube's own; the others are numbered after the one older apps show them in (901 and 902 in 9).
 */
export const VIDEO_GROUPS: readonly {
  name: string;
  genres: readonly Genre[];
}[] = [
  {
    name: msg('News and money'),
    genres: [
      g(901, msg('News'), 'news', [9, null], 'report headlines'),
      g(902, msg('Politics'), 'politics', [9, null], 'election government'),
      g(
        903,
        msg('World Affairs'),
        'world',
        [9, null],
        'war geopolitics international'
      ),
      g(
        904,
        msg('Activism'),
        'activism',
        [9, null],
        'rights freedom protest law nonprofit'
      ),
      g(2001, msg('Business'), 'business', [20, null], 'company startup work'),
      g(
        2002,
        msg('Finance'),
        'finance',
        [20, null],
        'economy money investing stocks gold'
      ),
      g(
        2003,
        msg('Crypto'),
        'crypto',
        [20, null],
        'bitcoin cryptocurrency coins'
      ),
      g(
        702,
        msg('Blockchain'),
        'blockchain',
        [7, null],
        'web3 smart contracts decentralized distributed ledger nodes consensus mining defi nft crypto',
        { within: 7 }
      ),
    ],
  },
  {
    name: msg('Knowledge'),
    genres: [
      g(4, msg('Education'), 'education', [4, null], 'learning school lecture'),
      g(12, msg('Science'), 'science', [12, null], 'physics biology chemistry'),
      g(1201, 'Space', 'space', [12, null], 'astronomy nasa', { within: 12 }),
      g(
        7,
        msg('Technology'),
        'technology',
        [7, null],
        'tech computers software linux'
      ),
      g(701, msg('AI'), 'ai', [7, null], 'artificial intelligence', {
        within: 7,
      }),
      g(23, 'History', 'history', [23, null], 'ancient past'),
      g(403, msg('Philosophy'), 'philosophy', [4, null], 'ideas psychology'),
      g(
        21,
        msg('Personal Development'),
        'growth',
        [21, null],
        'self improvement motivation'
      ),
    ],
  },
  {
    name: msg('Life'),
    genres: [
      g(
        13,
        msg('Health'),
        'health',
        [13, null],
        'wellness medicine medical nutrition'
      ),
      g(1301, msg('Fitness'), 'fitness', [13, null], 'workout gym yoga', {
        within: 13,
      }),
      g(10, msg('Food'), 'food', [10, null], 'cooking recipes'),
      g(5, msg('Lifestyle'), 'lifestyle', [5, null]),
      g(501, 'Style', 'style', [5, null], 'fashion beauty makeup hair'),
      g(1502, msg('Family'), 'family', [15, null], 'parenting'),
      g(1501, msg('Kids'), 'kids', [15, null], 'children'),
    ],
  },
  {
    name: msg('Home and outdoors'),
    genres: [
      g(1401, msg('DIY'), 'diy', [14, null], 'repair build woodworking howto'),
      g(1402, msg('Crafts'), 'crafts', [14, null], 'handmade knitting sewing'),
      g(
        1904,
        msg('Gardening'),
        'gardening',
        [19, null],
        'garden homestead farm off-grid permaculture'
      ),
      g(1901, msg('Nature'), 'nature', [19, null], 'wildlife landscape'),
      g(1902, msg('Environment'), 'environment', [19, null], 'climate ecology'),
      g(1903, msg('Animals'), 'animals', [19, null], 'pets dogs cats'),
      g(1701, msg('Travel'), 'travel', [17, null], 'places trips'),
      g(
        1702,
        msg('Outdoors'),
        'outdoors',
        [17, null],
        'adventure hiking camping survival'
      ),
      g(
        1703,
        msg('Vehicles'),
        'vehicles',
        [17, null],
        'cars autos motorcycles trucks'
      ),
    ],
  },
  {
    name: msg('Arts and fun'),
    genres: [
      g(3, msg('Music'), 'music', [3, null], 'songs concert dj mix'),
      g(16, msg('Comedy'), 'comedy', [16, null], 'funny satire standup'),
      g(6, msg('Gaming'), 'gaming', [6, null], 'games esports gameplay'),
      g(8, msg('Sports'), 'sport', [8, null], 'football boxing racing'),
      g(
        11,
        msg('Animation'),
        'animation',
        [11, null],
        'cartoons cartoon animated'
      ),
      g(24, msg('Anime'), 'anime', [24, null], 'manga'),
      g(
        504,
        msg('Entertainment'),
        'entertainment',
        [5, null],
        'film tv celebrity show movie talk clips'
      ),
      g(1801, msg('Art'), 'art', [18, null], 'painting drawing'),
      g(1802, msg('Design'), 'design', [18, null], 'architecture graphics'),
      g(1803, msg('Photography'), 'photography', [18, null], 'photos camera'),
    ],
  },
  {
    name: msg('Belief and mystery'),
    genres: [
      g(
        22,
        msg('Religion'),
        'religion',
        [22, null],
        'faith bible church islam'
      ),
      g(
        28,
        msg('Spirituality'),
        'spirituality',
        [28, null],
        'meditation consciousness'
      ),
      g(
        27,
        msg('Paranormal'),
        'paranormal',
        [27, null],
        'ufo aliens ghosts mysteries conspiracy'
      ),
      g(
        905,
        msg('True Crime'),
        'trueCrime',
        [9, null],
        'murder unsolved cases'
      ),
    ],
  },
  {
    name: 'Qortal',
    genres: [
      g(QORTAL, 'Qortal', 'qortal', [26, null], 'qdn qort hub q-apps'),
      g(
        29,
        msg('Privacy'),
        'privacy',
        [29, null],
        'security surveillance encryption'
      ),
    ],
  },
  {
    name: msg('Kind of video'),
    genres: [
      g(
        402,
        msg('Documentary'),
        'documentary',
        [4, 402],
        'docu documentaries',
        {
          form: true,
        }
      ),
      g(PODCAST, msg('Podcast'), 'podcast', [5, null], 'talk radio episode', {
        form: true,
      }),
      g(
        INTERVIEW,
        msg('Interview'),
        'interview',
        [5, null],
        'conversation guest',
        {
          form: true,
        }
      ),
      g(400, msg('Tutorial'), 'tutorial', [4, 400], 'how to guide course', {
        form: true,
      }),
      g(508, msg('Vlog'), 'vlog', [5, null], 'diary people blog', {
        form: true,
      }),
      g(509, 'Review', 'review', [5, null], 'test unboxing reaction', {
        form: true,
      }),
      g(510, msg('Trailer'), 'trailer', [5, null], 'teaser clip', {
        form: true,
      }),
      g(511, msg('Audiobook'), 'audiobook', [5, null], 'book reading chapter', {
        form: true,
      }),
      g(99, 'Other', 'other', [99, null]),
    ],
  },
];
export const VIDEO_GENRES: readonly Genre[] = VIDEO_GROUPS.flatMap(
  (x) => x.genres
);

/**
 * The kinds of music a music video has: those of Music's songs (lib/music/genres.ts, by the same
 * names). Only its owner picks them; everywhere else they are the category Music.
 */
export const MUSIC_VIDEO_GENRES: readonly Genre[] = (
  [
    [301, msg('Pop')],
    [302, msg('Rock'), 'rock and roll'],
    [303, 'Metal', 'heavy metalcore'],
    [304, msg('Punk'), 'ska hardcore'],
    [305, msg('Alternative & Indie'), 'grunge new wave shoegaze'],
    [306, msg('Electronic & Dance'), 'edm dubstep drum and bass dnb synthwave'],
    [307, 'House', 'deep house'],
    [308, msg('Techno')],
    [309, msg('Trance'), 'psytrance goa'],
    [310, msg('Ambient & Chill'), 'lofi lounge downtempo'],
    [311, msg('Hip-Hop'), 'rap trap drill'],
    [312, msg('R&B & Soul'), 'rnb motown'],
    [313, msg('Funk & Disco')],
    [314, msg('Jazz'), 'swing big band'],
    [315, msg('Blues')],
    [316, 'Classical', 'orchestra opera piano symphony'],
    [317, 'Country', 'bluegrass western'],
    [318, msg('Folk & Songwriters'), 'singer songwriter acoustic americana'],
    [319, msg('Reggae & Dub'), 'dancehall'],
    [320, 'Latin', 'salsa bachata reggaeton samba flamenco'],
    [321, 'World', 'traditional ethnic celtic african indian'],
    [322, msg('Christian & Gospel'), 'worship church hymns'],
    [323, msg('New Age & Meditation'), 'mantra healing yoga'],
    [324, msg('Soundtracks'), 'film score game musical'],
    [399, 'Other', 'comedy children holiday instrumental'],
  ] as const
).map(([id, name, words]) =>
  g(id, name, 'music', [MUSIC, null], words, { within: MUSIC })
);
const isMusicKind = (id: number): boolean =>
  MUSIC_VIDEO_GENRES.some((x) => x.id === id);
const isTalk = (id: number): boolean => id === PODCAST || id === INTERVIEW;
/** Whether a title says that it is a podcast or an interview. */
export const isTalkFiled = (v: Filed): boolean =>
  (exactGenres(v) ?? []).some(isTalk);
/** Whether a video is in Music. (A talk about music has a page of its own.) */
export const isMusicFiled = (v: Filed): boolean =>
  inEveryGenre(v, [MUSIC]) && !isTalkFiled(v);

/** What podcasts and interviews are about: categories of videos, so that every app finds them there too. */
export const PODCAST_TOPICS: readonly number[] = [
  901,
  902,
  903,
  904,
  2001,
  2002,
  2003,
  QORTAL,
  29,
  7,
  701,
  12,
  4,
  23,
  403,
  13,
  21,
  22,
  28,
  27,
  905,
  16,
  504,
  3,
  8,
  6,
  5,
  1502,
  1904,
];

/** What to pick from for a title of this kind. */
export const genresFor = (kind: FiledKind): readonly Genre[] =>
  kind === 'movie'
    ? MOVIE_GENRES
    : kind === 'series'
      ? SERIES_GENRES
      : kind === 'music'
        ? MUSIC_VIDEO_GENRES
        : kind === 'podcast'
          ? TOPICS
          : VIDEO_GENRES;
const TOPICS = PODCAST_TOPICS.map((id) =>
  VIDEO_GENRES.find((x) => x.id === id)!
);

/** What is said about the genres of a kind: whole sentences, as other languages bend the words. */
interface GenreWords {
  readonly title: string;
  readonly find: string;
  readonly choose: string;
  upTo: (n: number) => string;
  none: (typed: string) => string;
  /** An old genre that was two ideas in one. */
  isTwo: (name: string) => string;
  newFor: (what: string) => string;
}
const GENRES: GenreWords = {
  get title() {
    return t('Genres');
  },
  get find() {
    return t('Find a genre');
  },
  get choose() {
    return t('Choose genres');
  },
  upTo: (n) => tn(n, 'Pick up to {n} genre.', 'Pick up to {n} genres.'),
  none: (typed) => t('No genre is called “{typed}”.', { typed }),
  isTwo: (name) => t('“{name}” is two genres now. Which fits best?', { name }),
  newFor: (what) => t('New genres: {what}', { what }),
};
export const GENRE_WORDS: Readonly<Record<FiledKind, GenreWords>> = {
  video: {
    get title() {
      return t('Categories');
    },
    get find() {
      return t('Find a category');
    },
    get choose() {
      return t('Choose categories');
    },
    upTo: (n) =>
      tn(n, 'Pick up to {n} category.', 'Pick up to {n} categories.'),
    none: (typed) => t('No category is called “{typed}”.', { typed }),
    isTwo: (name) =>
      t('“{name}” is two categories now. Which fits best?', { name }),
    newFor: (what) => t('New categories: {what}', { what }),
  },
  movie: GENRES,
  series: GENRES,
  music: {
    get title() {
      return t('Kinds of music');
    },
    get find() {
      return t('Find a kind of music');
    },
    get choose() {
      return t('Choose kinds of music');
    },
    upTo: (n) =>
      tn(n, 'Pick up to {n} kind of music.', 'Pick up to {n} kinds of music.'),
    none: (typed) => t('No kind of music is called “{typed}”.', { typed }),
    isTwo: (name) =>
      t('“{name}” is two kinds of music now. Which fits best?', { name }),
    newFor: (what) => t('New kinds of music: {what}', { what }),
  },
  podcast: {
    get title() {
      return t('Topics');
    },
    get find() {
      return t('Find a topic');
    },
    get choose() {
      return t('Choose topics');
    },
    upTo: (n) => tn(n, 'Pick up to {n} topic.', 'Pick up to {n} topics.'),
    none: (typed) => t('No topic is called “{typed}”.', { typed }),
    isTwo: (name) =>
      t('“{name}” is two topics now. Which fits best?', { name }),
    newFor: (what) => t('New topics: {what}', { what }),
  },
};

export const kindOf = (category: number | null | undefined): GenreKind =>
  category === MOVIES ? 'movie' : category === SERIES ? 'series' : 'video';

/**
 * Q-Tube's genres and categories from before that were two ideas in one, or that nobody can pick
 * any more, with what each stands for now.
 */
const OLD_GENRES: ReadonlyMap<
  number,
  { name: string; now: readonly number[] }
> = new Map([
  [101, { name: msg('Action & Adventure'), now: [120, 121] }],
  [104, { name: msg('Fantasy & Science Fiction'), now: [126, 133] }],
  [105, { name: msg('Horror & Thriller'), now: [128, 136] }],
  [108, { name: msg('Family & Kids'), now: [125, 129] }],
  [110, { name: msg('Mystery & Crime'), now: [132, 124] }],
  [111, { name: msg('Historical & War'), now: [127, 138] }],
  [112, { name: msg('Musicals & Music Films'), now: [131, 130] }],
  [113, { name: msg('Indie Films'), now: [] }],
  [114, { name: msg('International Films'), now: [] }],
  [115, { name: msg('Biographies & True Stories'), now: [123, 137] }],
  // Subscreen's own "Other".
  [116, { name: 'Other', now: [199] }],
  [203, { name: msg('Reality & Competition'), now: [240, 241] }],
  [205, { name: msg('Sci-Fi & Fantasy'), now: [233, 226] }],
  [206, { name: msg('Crime & Mystery'), now: [224, 232] }],
  [208, { name: msg('Kids & Family'), now: [229, 225] }],
  [210, { name: msg('Action & Adventure'), now: [220, 221] }],
  [211, { name: msg('Horror & Thriller'), now: [228, 236] }],
  [214, { name: msg('International Series'), now: [] }],
  [216, { name: 'Other', now: [299] }],
  [9, { name: msg('News & Politics'), now: [901, 902] }],
  [14, { name: msg('DIY & Crafts'), now: [1401, 1402] }],
  [15, { name: msg('Kids & Family'), now: [1501, 1502] }],
  [17, { name: msg('Travel & Adventure'), now: [1701, 1702] }],
  [18, { name: msg('Art & Design'), now: [1801, 1802] }],
  [19, { name: msg('Nature & Environment'), now: [1901, 1902] }],
  [20, { name: msg('Business & Finance'), now: [2001, 2002] }],
  [25, { name: msg('Cartoons'), now: [11] }],
]);

const BY_ID = new Map(
  [
    ...MOVIE_GENRES,
    ...SERIES_GENRES,
    ...VIDEO_GENRES,
    ...MUSIC_VIDEO_GENRES,
  ].map((x) => [x.id, x])
);

/** Q-Tube's own code from before, for one that always was one idea (Drama is still 103). */
const isOldCode = (id: number): boolean => {
  const [category, subcategory] = BY_ID.get(id)?.old ?? [];
  return id === (subcategory ?? category);
};

export const genreById = (id: number | null | undefined): Genre | undefined =>
  id == null ? undefined : BY_ID.get(id);

/** Its icon, for one from before that of the first it stands for. */
export const genreIcon = (id: number): CategoryIconName | undefined =>
  id === MOVIES
    ? 'movies'
    : id === SERIES
      ? 'tv'
      : (BY_ID.get(id) ?? BY_ID.get(OLD_GENRES.get(id)?.now[0] ?? NaN))?.icon;

/** A category of videos, one from before too: not a movie's or a series' genre. */
export const isVideoCategory = (id: number): boolean =>
  VIDEO_GENRES.some((x) => x.id === id) ||
  isMusicKind(id) ||
  (id > SERIES && id < 100 && OLD_GENRES.has(id));

/**
 * The categories Home and the search show first, the ones most used on Qortal in front. The new ones
 * with no videos yet (isNew) are only in the whole list.
 */
export const TOP_CATEGORIES: readonly number[] = [
  MOVIES,
  SERIES,
  901,
  902,
  402,
  4,
  3,
  13,
  2001,
  2002,
  12,
  7,
  23,
  16,
  11,
  24,
  6,
  8,
  5,
  10,
  1701,
  1901,
  22,
  28,
  27,
  QORTAL,
  29,
];

/** Whether no video from before can be in it: older apps had nothing like it. */
export const isNew = (id: number): boolean =>
  isVideoCategory(id) && genreKeywords(id).length === 1;

/** Names that are another word elsewhere, or could be: with what they are, as in the files. */
const APART: ReadonlyMap<string, string> = new Map([
  ['Other', msg('Other ## genre')],
  ['Action', msg('Action ## film genre')],
  ['Western', msg('Western ## film genre')],
  ['Reality', msg('Reality ## TV genre')],
  ['Soap', msg('Soap ## TV genre')],
  ['History', msg('History ## the past')],
  ['Space', msg('Space ## astronomy')],
  ['Style', msg('Style ## fashion')],
  ['Review', msg('Review ## kind of video')],
  ['Classical', msg('Classical ## music genre')],
  ['Country', msg('Country ## music genre')],
  ['House', msg('House ## music genre')],
  ['Latin', msg('Latin ## music genre')],
  ['Metal', msg('Metal ## music genre')],
  ['World', msg('World ## music genre')],
]);
/** The `name` of a genre as it is shown. */
export const shownGenre = (name: string): string => tr(APART.get(name) ?? name);
/** The same for a text that is kept (tp). */
export const genrePhrase = (name: string): Phrase => ({
  text: APART.get(name) ?? name,
});

/** The English name by an id, to compare or to look for in what people wrote: never shown. */
export const genreNameEn = (id: number | null | undefined): string =>
  id == null
    ? ''
    : id === MOVIES
      ? msg('Movies')
      : id === SERIES
        ? msg('TV Series')
        : (BY_ID.get(id)?.name ?? OLD_GENRES.get(id)?.name ?? '');

/** The name of a genre or category, one from before too; '' when there is none by that id. */
export const genreName = (id: number | null | undefined): string =>
  shownGenre(genreNameEn(id));

/** How a title is filed: its old fields, and the exact genres if its owner picked them. */
export interface Filed {
  category?: number | null;
  subcategory?: number | null;
  genres?: readonly number[] | null;
  /** Genres in its document that only a later version of Q-Tube knows: nothing shows them. */
  newer?: readonly number[];
}

/** Those of a list that this version knows nothing of. */
function newerGenres(ids: unknown): { newer?: number[] } {
  const newer = (Array.isArray(ids) ? ids.map(Number) : []).filter(
    (id, i, all) =>
      Number.isInteger(id) &&
      id > SERIES &&
      id < 1_000_000 &&
      !BY_ID.has(id) &&
      !OLD_GENRES.has(id) &&
      all.indexOf(id) === i
  );
  return newer.length ? { newer: newer.slice(0, GENRES_MAX) } : {};
}

/** Only genres of that kind, each once, up to the most a title has. */
export function cleanGenres(ids: unknown, kind: GenreKind): number[] {
  if (!Array.isArray(ids)) return [];
  const known = genresFor(kind);
  const out: number[] = [];
  for (const one of ids) {
    const id = Number(one);
    const fits =
      known.some((x) => x.id === id) || (kind === 'video' && isMusicKind(id));
    if (fits && !out.includes(id)) out.push(id);
  }
  return out.slice(0, GENRES_MAX);
}

/** The one older apps file a title under: the first that says what it is about. */
const mainOf = (genres: readonly number[]): Genre | undefined => {
  const list = genres.flatMap((id) => BY_ID.get(id) ?? []);
  return list.find((x) => !x.form) ?? list[0];
};

/** "Other" was written with two codes over time. */
const sameOther = (sub: number | null) =>
  sub === 116 ? 199 : sub === 216 ? 299 : sub;

/** The old category and subcategory a title with these genres is published with. */
export function filedUnder(
  genres: readonly number[]
): { category: number; subcategory: number | null } | null {
  const main = mainOf(genres);
  if (!main) return null;
  const [category, subcategory] = main.old;
  if (subcategory !== null) return { category, subcategory };
  // A documentary or a tutorial about education: older apps know those under it.
  const detail = genres
    .map((id) => BY_ID.get(id)?.old)
    .find((old) => old && old[0] === category && old[1] !== null);
  return { category, subcategory: detail?.[1] ?? null };
}

/**
 * The exact genres of a title, if its owner picked them (null: none). An app that knows only the
 * old fields may have changed those since: then they count, and the list is out of date.
 */
export function exactGenres(v: Filed): number[] | null {
  if (v.category == null || !v.genres?.length) return null;
  const list = cleanGenres([...v.genres], kindOf(v.category));
  const old = filedUnder(list);
  if (!old || old.category !== v.category) return null;
  // A video's subcategory was never more than a detail of its category; a movie's is its genre.
  if (
    kindOf(v.category) !== 'video' &&
    old.subcategory !== sameOther(v.subcategory ?? null)
  )
    return null;
  return list;
}

/** Whether its owner picked its genres, in a later version of Q-Tube too. */
export const isExact = (v: Filed): boolean =>
  exactGenres(v) !== null || Boolean(v.newer?.length && !v.genres?.length);

/**
 * What the old fields of a title stand for: a list for each thing they say. One of two genres in a
 * list fits, or both: only its owner knows.
 */
function fromOld(category: number, subcategory: number | null): number[][] {
  const now = (id: number): (readonly number[])[] => {
    const list = OLD_GENRES.get(id)?.now ?? (BY_ID.has(id) ? [id] : []);
    return list.length ? [list] : [];
  };
  if (kindOf(category) !== 'video')
    // A code of another category was left there by mistake.
    return subcategory && Math.floor(subcategory / 100) === category
      ? now(subcategory).map((x) => [...x])
      : [];
  const out = now(category).map((x) => [...x]);
  // Documentary and Tutorial were under Education only; Q-Tube's form also left them (and the
  // movies' Documentaries) on videos moved to another category.
  if (subcategory === 402 || subcategory === 106 || subcategory === 204)
    out.push([402]);
  if (subcategory === 400) out.push([400]);
  if (subcategory === 401 && category === 4) out.push([QORTAL]);
  return out;
}

const saidOf = (v: Filed): number[][] =>
  exactGenres(v)?.map((id) => [id]) ??
  (v.category == null ? [] : fromOld(v.category, v.subcategory ?? null));

/** Every genre a title shows under. */
export const genresOf = (v: Filed): number[] => saidOf(v).flat();

/** Whether one of these genres is `id`, or one it stands for (an old link), or within it. */
const says = (list: readonly number[], id: number): boolean => {
  const wanted = OLD_GENRES.get(id)?.now ?? [id];
  return list.some(
    (x) => wanted.includes(x) || wanted.includes(BY_ID.get(x)?.within ?? NaN)
  );
};

/** Whether a title shows under a genre or category, one from before too (an old link). */
export function inGenre(v: Filed, id: number): boolean {
  if (id === MOVIES || id === SERIES) return v.category === id;
  if (id === NO_GENRE) return genresOf(v).length === 0;
  // An old one that is no genre now ("Indie Films"): the titles that still have it.
  if (OLD_GENRES.get(id)?.now.length === 0) return v.subcategory === id;
  return says(genresOf(v), id);
}

/**
 * Whether a title is all of these at once. An old genre says "Fantasy or Sci-Fi", so it never
 * counts for both.
 */
export function inEveryGenre(v: Filed, ids: readonly number[]): boolean {
  if (!ids.every((id) => inGenre(v, id))) return false;
  return saidOf(v).every(
    (list) => list.length < 2 || ids.filter((id) => says(list, id)).length < 2
  );
}

/**
 * The genres a title is shown with: the exact ones, or its old one by its old name (which of the
 * two it is, only its owner knows). Each id finds the others like it (inGenre).
 */
export function genreTags(v: Filed): { id: number; name: string }[] {
  const tag = (id: number) => ({ id, name: genreName(id) });
  const exact = exactGenres(v);
  if (exact) return exact.map(tag);
  if (v.category == null) return [];
  const said = saidOf(v);
  const id = kindOf(v.category) === 'video' ? v.category : (v.subcategory ?? 0);
  const old = OLD_GENRES.get(id);
  if (!old) return said.map(([x]) => tag(x));
  // One idea under another name or number (Cartoons, Subscreen's Other): that one.
  if (old.now.length === 1) return said.map(([x]) => tag(x));
  return [
    { id, name: shownGenre(old.name) },
    ...said.slice(old.now.length ? 1 : 0).map(([x]) => tag(x)),
  ];
}

/** The genres an owner may have meant by a title's old one (`name`: in English), to pick from. */
export function oldChoice(v: Filed): { name: string; now: number[] } | null {
  if (exactGenres(v) || v.category == null) return null;
  const id = kindOf(v.category) === 'video' ? v.category : v.subcategory;
  const old = id ? OLD_GENRES.get(id) : undefined;
  return old && old.now.length > 1
    ? { name: old.name, now: [...old.now] }
    : null;
}

// ---------------------------------------------------------------- picking them

/** The genres a title has so far, to go on from: the exact ones, or its old one if that is one idea. */
export function pickedGenres(v: Filed): number[] {
  return exactGenres(v) ?? (oldChoice(v) ? [] : genresOf(v));
}

/** What a title is published as: Music when that is what a video is mostly about, a podcast when it says so. */
export function filedKind(v: Filed): FiledKind {
  const kind = kindOf(v.category);
  if (kind !== 'video') return kind;
  const genres = pickedGenres(v);
  if (genres.some(isTalk)) return 'podcast';
  const main = mainOf(genres);
  return main && (main.id === MUSIC || isMusicKind(main.id))
    ? 'music'
    : 'video';
}

/** Whether a title of this kind says so by itself with this one: nobody has to pick it. */
const saidByKind = (kind: FiledKind, id: number): boolean =>
  kind === 'music' ? id === MUSIC : kind === 'podcast' && isTalk(id);

/** The genres picked for a title: without Music for a music video, or that a podcast is one. */
export const chosenGenres = (v: Filed, kind: FiledKind = filedKind(v)) =>
  pickedGenres(v).filter((id) => !saidByKind(kind, id));

/** Whether a podcast is one, an interview, or both. */
export const talkOf = (v: Filed): number[] => {
  const said = pickedGenres(v).filter(isTalk);
  return said.length ? said : [PODCAST];
};

/** The genres of a title of this kind as they are published, with what the kind says by itself. */
function withKind(kind: FiledKind, genres: readonly number[]): number[] {
  if (kind === 'music') {
    // A kind of music is Music already, and comes first: that is what the video is.
    const kinds = genres.filter(isMusicKind);
    const others = genres.filter((id) => id !== MUSIC && !isMusicKind(id));
    return [...(kinds.length ? kinds : [MUSIC]), ...others].slice(
      0,
      GENRES_MAX
    );
  }
  if (kind === 'podcast') {
    const said = genres.filter(isTalk);
    const forms = said.length ? said : [PODCAST];
    const topics = genres.filter((id) => !isTalk(id));
    return [...topics.slice(0, GENRES_MAX - forms.length), ...forms];
  }
  return [...genres];
}

const KIND_CATEGORY: Partial<Record<FiledKind, number>> = {
  movie: MOVIES,
  series: SERIES,
};

/** How a title of this kind with these genres is filed. */
export const filedAs = (kind: FiledKind, picked: readonly number[]): Filed => {
  const genres = withKind(kind, picked);
  return {
    ...(filedUnder(genres) ?? {
      category: KIND_CATEGORY[kind] ?? null,
      subcategory: null,
    }),
    genres,
  };
};

/** The same title with other genres chosen for it. */
export const filedWith = (
  v: Filed,
  kind: FiledKind,
  chosen: readonly number[],
  /** For a podcast: what it is now. */
  talk: readonly number[] = talkOf(v)
): Filed => filedAs(kind, kind === 'podcast' ? [...chosen, ...talk] : chosen);

/** Another kind of video that has this category as its own: Music, a kind of music, Podcast, Interview. */
export const kindWith = (id: number): 'music' | 'podcast' | null =>
  id === MUSIC || isMusicKind(id) ? 'music' : isTalk(id) ? 'podcast' : null;

/** A title that has just become that kind, with the category it was chosen by: that one is its main one. */
export function filedBy(v: Filed, id: number): Filed {
  if (isTalk(id)) return filedAs('podcast', [...chosenGenres(v), id]);
  if (!isMusicKind(id)) return v;
  return filedAs('music', [id, ...chosenGenres(v).filter((x) => x !== id)]);
}

/**
 * The same for another kind: Comedy stays Comedy, and what the other kind has not is left out. A
 * kind of music is Music for a movie or as the topic of a podcast.
 */
export function filedAsKind(v: Filed, kind: FiledKind): Filed {
  if (filedKind(v) === kind) return filedAs(kind, pickedGenres(v));
  // Nothing else says what music it is.
  if (kind === 'music') return filedAs(kind, []);
  const names = chosenGenres(v).map((id) =>
    genreNameEn(isMusicKind(id) ? MUSIC : id)
  );
  const known = genresFor(kind).filter(
    (x) => kind !== 'video' || !kindWith(x.id)
  );
  const ids = names.flatMap(
    (name) => known.find((x) => x.name === name)?.id ?? []
  );
  return filedAs(kind, [...new Set(ids)]);
}

// ---------------------------------------------------------------- as published

const digits = (v: unknown): number | null => {
  const s =
    typeof v === 'number' || typeof v === 'string' ? String(v).trim() : '';
  return /^\d{1,6}$/.test(s) ? Number(s) : null;
};

/** The fields of a title's document. */
export function filedFrom(doc: {
  category?: unknown;
  subcategory?: unknown;
  genres?: unknown;
}): Filed {
  const category = digits(doc.category);
  return {
    category,
    subcategory: digits(doc.subcategory),
    genres: cleanGenres(doc.genres, kindOf(category)),
    ...newerGenres(doc.genres),
  };
}

/** Reads the start of a QDN description. */
export function filedFromHeader(description: string | null | undefined): {
  category: number | null;
  subcategory: number | null;
  genres?: number[];
  newer?: number[];
} {
  const head = /\*\*(category:\d[^*]*)/.exec(description ?? '')?.[1];
  const m = /^category:(\d+);(?:subcategory:(\d*);?)?/.exec(head ?? '');
  if (!m) return { category: null, subcategory: null };
  const category = Number(m[1]);
  const exact = /;g:\.([\d.]*)\.(?:;|$)/
    .exec(head!)?.[1]
    .split('.')
    .map(Number);
  const genres = cleanGenres(exact, kindOf(category));
  return {
    category,
    subcategory: m[2] ? Number(m[2]) : null,
    ...(genres.length ? { genres } : {}),
    ...newerGenres(exact),
  };
}

/**
 * The start of a title's QDN description, up to its codes: the old category and subcategory, those
 * of its further genres, and the exact ones, with those of a later version in their places.
 */
export function headerCodes(doc: {
  category?: unknown;
  subcategory?: unknown;
  genres?: unknown;
}): string {
  const v = filedFrom(doc);
  const pair = (c: number | null, s: number | null) =>
    `category:${c ?? ''};subcategory:${s ?? ''};`;
  const main = pair(v.category ?? null, v.subcategory ?? null);
  if (!isExact(v)) return main;
  const wanted = [...(exactGenres(v) ?? []), ...(v.newer ?? [])];
  const exact = [...new Set((doc.genres as unknown[]).map(Number))]
    .filter((id) => wanted.includes(id))
    .slice(0, GENRES_MAX);
  const more = new Set<string>();
  for (const id of exact) {
    const known = BY_ID.get(id);
    if (!known) continue;
    const { old, form } = known;
    const [c, s] = old;
    if (s === null) {
      // A podcast is not also a Lifestyle video.
      if (c !== v.category && !form) more.add(`category:${c};`);
    } else if (c !== v.category || s !== v.subcategory) more.add(pair(c, s));
  }
  return `${main}${[...more].join('')}g:.${exact.join('.')}.;`;
}

/** The `genres` key of a title's document: none when no genre was picked. */
export const genresKey = (
  genres: readonly number[] | null | undefined
): { genres?: number[] } => (genres?.length ? { genres: [...genres] } : {});

/** Whether two titles are filed the same. */
export const sameFiling = (a: Filed, b: Filed): boolean =>
  (a.category ?? null) === (b.category ?? null) &&
  (a.subcategory ?? null) === (b.subcategory ?? null) &&
  (a.genres ?? []).join() === (b.genres ?? []).join();

/** The bytes QDN keeps of a description. */
const DESCRIPTION_BYTES = 240;

/**
 * A whole QDN description: its start (`codes`: what stands between the stars) and as much of the
 * text as there is room for.
 */
export function qdnDescription(codes: string, text: string): string {
  const head = `**${codes}**`;
  let room = DESCRIPTION_BYTES - utf8Length(head);
  let kept = '';
  for (const ch of text) {
    room -= utf8Length(ch);
    if (room < 0) break;
    kept += ch;
  }
  return head + kept;
}
const utf8Length = (s: string) => new TextEncoder().encode(s).length;

/**
 * What to look for in the QDN descriptions to find the titles of a genre or category: any of these
 * (the node's `keywords`). The rows still have to pass inGenre: an old code can stand for two.
 */
export function genreKeywords(id: number): string[] {
  if (id === MOVIES || id === SERIES) return [`category:${id};`];
  const wanted = OLD_GENRES.get(id)?.now ?? [id];
  const out = new Set<string>();
  // (All kinds of music have `category:3;` too: not one word for each.)
  for (const x of BY_ID.values())
    if (says([x.id], id) && !(id === MUSIC && isMusicKind(x.id)))
      out.add(`.${x.id}.`);
  // Its old codes: a genre's has the category's number in front (104, 205), a category has none.
  const code = (one: number) =>
    one >= 100 && one < 300
      ? `category:${Math.floor(one / 100)};subcategory:${one};`
      : `category:${one};`;
  for (const [one, old] of OLD_GENRES)
    if (one === id || old.now.some((x) => wanted.includes(x)))
      out.add(code(one));
  for (const one of wanted)
    if (one < 300 && BY_ID.has(one) && isOldCode(one)) out.add(code(one));
  if (wanted.includes(402))
    for (const s of [402, 106, 204]) out.add(`subcategory:${s};`);
  if (wanted.includes(400)) out.add('subcategory:400;');
  if (wanted.includes(QORTAL)) out.add('category:4;subcategory:401;');
  return [...out];
}

/**
 * The searches that together find every video in all of these categories: its QDN description has
 * `description` (when given) and any of `keywords`. Their rows still have to pass inEveryGenre.
 */
export function genreSearches(
  ids: readonly number[]
): { description?: string; keywords: string[] }[] {
  if (ids.length < 2) return ids.map((id) => ({ keywords: genreKeywords(id) }));
  const words = ids
    .map((id) => {
      const all = genreKeywords(id);
      return {
        exact:
          id === MUSIC
            ? [`category:${MUSIC};`]
            : all.filter((w) => w.startsWith('.')),
        category: all.filter((w) => /^category:\d+;$/.test(w)),
        detail: all.filter((w) => w.includes('subcategory:')),
      };
    })
    .sort((a, b) => a.exact.length - b.exact.length);
  const [one, two] = words;
  const out = one.exact.map((description) => ({
    description,
    keywords: two.exact,
  }));
  // From before: a category, and Documentary or Tutorial as its detail.
  const detail = words.find((w) => w.detail.length);
  const other = words.find((w) => w !== detail && w.category.length);
  if (ids.length === 2 && detail && other)
    for (const description of other.category)
      out.push({ description, keywords: detail.detail });
  return out;
}

// ---------------------------------------------------------------- a choice of several

/** Categories in an address: "12-402" (Science that is a documentary). Unknown ones are left out. */
export function readCategories(raw: string | null | undefined): number[] {
  const ids = (raw ?? '')
    .split(/[-,.]/)
    .filter((x) => /^\d{1,6}$/.test(x))
    .map(Number);
  const known = ids.filter(
    (id) => id === MOVIES || id === SERIES || isVideoCategory(id)
  );
  // Movies and TV Series have pages of their own, with their own genres.
  const page = known.find((id) => id === MOVIES || id === SERIES);
  return page ? [page] : [...new Set(known)].slice(0, GENRES_MAX);
}

/** Genres of Movies or TV Series in an address, one from before (104) and NO_GENRE too. */
export function readGenres(
  raw: string | null | undefined,
  category: number
): number[] {
  const ids = (raw ?? '')
    .split(/[-,.]/)
    .filter((x) => /^\d{1,6}$/.test(x))
    .map(Number);
  const known = ids.filter(
    (id) =>
      id === NO_GENRE ||
      (Math.floor(id / 100) === category && genreName(id) !== '')
  );
  // Without a genre and with one is nothing.
  return known.includes(NO_GENRE)
    ? [NO_GENRE]
    : [...new Set(known)].slice(0, GENRES_MAX);
}

/** For the address; null for none. */
export const writeIds = (ids: readonly number[]): string | null =>
  ids.join('-') || null;

/** "Science + Documentary" */
export const genreNames = (ids: readonly number[]): string =>
  ids
    .map((id) => (id === NO_GENRE ? t('No genre') : genreName(id)))
    .join(' + ');

/** How many titles show under each genre, those without one under NO_GENRE. */
export function countGenres(titles: readonly Filed[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const v of titles) {
    const own = genresOf(v);
    for (const id of own.length ? own : [NO_GENRE])
      out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/** What else the titles in all of `ids` are, with how many of them. */
export function genresAlong(
  titles: readonly Filed[],
  ids: readonly number[]
): Map<number, number> {
  const out = new Map<number, number>();
  if (!ids.length || ids.length >= GENRES_MAX || ids.includes(NO_GENRE))
    return out;
  for (const v of titles) {
    if (!inEveryGenre(v, ids)) continue;
    for (const id of genresOf(v))
      if (!ids.includes(id) && inEveryGenre(v, [...ids, id]))
        out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/** The one that says most about a video, to look for others like it. */
export function mainGenre(v: Filed): number | null {
  const exact = exactGenres(v);
  const id = exact ? mainOf(exact)?.id : v.category;
  // Few videos say what kind of music they are.
  return id == null ? null : isMusicKind(id) ? MUSIC : id;
}

/** The share of the two titles' genres that both have, 0 to 1. */
export function genreOverlap(a: Filed, b: Filed): number {
  const [x, y] = [genresOf(a), genresOf(b)];
  const both = x.filter((id) => y.includes(id)).length;
  return both ? both / new Set([...x, ...y]).size : 0;
}

/** How alike two titles are by what they are about, 0 to 1: the category is half, the genres in it the rest. */
export function likeness(a: Filed, b: Filed): number {
  const same = a.category != null && a.category === b.category ? 1 : 0;
  // Of one of them no more is known than its category.
  if (!genresOf(a).length || !genresOf(b).length) return same;
  // Or than that it is music: of the other one its kind of music says no more then.
  const plain = [a, b].some((v) => genresOf(v).includes(MUSIC));
  const [x, y] = plain ? [asPlainMusic(a), asPlainMusic(b)] : [a, b];
  return 0.5 * same + 0.5 * genreOverlap(x, y);
}

/** The same title without which kind of music it is. */
const asPlainMusic = (v: Filed): Filed => ({
  ...v,
  genres: [...new Set(genresOf(v).map((id) => (isMusicKind(id) ? MUSIC : id)))],
});

// ---------------------------------------------------------------- looking one up

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * What a search in the list of a kind finds: that kind's own first, then those of `others`, which only
 * a press picks. `first`: what Enter picks, so never another kind than the one that is open.
 */
export function findIn(
  own: readonly Genre[],
  others: readonly Genre[],
  typed: string
): { found: Genre[]; first?: Genre } {
  const found = findGenres(own, typed);
  return { found: [...found, ...findGenres(others, typed)], first: found[0] };
}

/**
 * The genres a few typed letters may mean: by name first, as shown or in English, then by the other
 * words for them.
 */
export function findGenres(list: readonly Genre[], typed: string): Genre[] {
  const wanted = plain(typed);
  if (!wanted) return [...list];
  const starts = (s: string) => ` ${plain(s)}`.includes(` ${wanted}`);
  const joined = wanted.replace(/ /g, '');
  const names = (x: Genre) => [shownGenre(x.name), x.name];
  const byName = list.filter((x) =>
    names(x).some(
      (n) => starts(n) || plain(n).replace(/ /g, '').startsWith(joined)
    )
  );
  // "Techno" is Techno before it is Technology.
  const exact = byName.filter((x) => names(x).some((n) => plain(n) === wanted));
  return [
    ...exact,
    ...byName.filter((x) => !exact.includes(x)),
    ...list.filter((x) => !byName.includes(x) && starts(x.words ?? '')),
  ];
}
