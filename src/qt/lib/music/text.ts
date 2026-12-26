// Cleaning what publishers write about their songs: titles with track numbers, file endings or the
// album in them, artists that are no artist, encoded letters. All of it comes from strangers: what
// is kept has a longest length and no control characters. Pure, so it can be tested on its own.

const TITLE_MAX = 160;
const ARTIST_MAX = 120;

/** One line of plain text, at most `max` characters long. */
export function line(text: unknown, max = TITLE_MAX): string {
  if (typeof text !== 'string') return '';
  const t = text
    .slice(0, max * 4)
    // Control characters, and those that turn the direction of the text around them.
    .replace(
      /[\p{Cc}\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufffd]+/gu,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max
    ? `${[...t]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
    : t;
}

/** `text` with its %20 and the like as letters; one cut off at the end is left out. */
export function decoded(text: string): string {
  if (!/%[0-9a-f]{2}/i.test(text)) return text;
  // The end can be cut in the middle of a letter that takes several of them.
  for (
    let t = text.replace(/%[0-9a-f]?$/i, ''), i = 0;
    i < 5;
    i++, t = t.replace(/%[0-9a-f]{2}$/i, '')
  ) {
    try {
      return decodeURIComponent(t);
    } catch {
      /* try it one letter shorter */
    }
  }
  return text;
}

/** For comparing and searching: small letters without accents, words apart by one space. */
export const folded = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}'’`´]+/gu, '')
    .replace(/ł/g, 'l')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const AUDIO_ENDING =
  /\.(mp3|m4a|m4b|aac|flac|wav|ogg|oga|opus|wma|aiff?|alac|weba|webm)$/i;
/** The file is audio by its name. */
export const isAudioName = (name: string): boolean =>
  AUDIO_ENDING.test(name.trim());

/** A file's name as a title: no ending, and spaces for its underscores. */
export function nameOfFile(name: string): string {
  const t = name.trim().replace(/\.[a-z0-9]{2,5}$/i, '');
  return line(/\s/.test(t) ? t : t.replace(/[_]+/g, ' '));
}

const NO_ARTIST =
  /^(n a|none|null|undefined|unknown( artists?)?|various( artists?)?|artists?|author|va|test|track \d+|\d{1,2}|0\d+|(cd|dis[ck]) ?\d+|\d+ \d+ \d+)?$/;

/** An artist's name, or null when what is written is none. */
export function cleanArtist(text: unknown): string | null {
  const t = line(text, ARTIST_MAX)
    .replace(/\s*[([]?\s*(copyright|©|\(c\))\s*\d{4}.*$/i, '')
    .trim();
  return NO_ARTIST.test(folded(t)) ? null : t;
}

/** One artist, however it is written: without the guests, capitals, accents and "The". */
export function artistKey(name: string): string {
  const main = name.replace(/\s*[([]?\s*\b(feat|ft|featuring)\b\.?\s.*$/i, '');
  const key = folded(main || name).replace(/^the (?=.)/, '');
  // A name of signs only ("!!!") stays what it is.
  return key || name.trim().toLowerCase();
}

const SPLIT = /\s+[-–—~·]\s+/;

/** "07. Drown", "02 Skies On Fire", "085-American Dream": the number of the track and its title. */
export function withoutNumber(
  title: string,
  sure = false
): { title: string; track?: number } {
  const m =
    /^(\d{1,3})\s*[.)\-–_]\s+(?=\S)/.exec(title) ??
    /^(0\d{1,2})[\s.)\-–_]+(?=\p{L})/u.exec(title) ??
    (sure ? /^(\d{1,3})[\s.)\-–_]+(?=\S)/.exec(title) : null);
  if (!m) return { title };
  const track = Number(m[1]);
  return {
    title: title.slice(m[0].length).trim(),
    ...(track > 0 ? { track } : {}),
  };
}

/** Takes `start` and the dash after it off the title; null when it does not begin with it. */
function after(title: string, start: string | null): string | null {
  if (
    !start ||
    title.length <= start.length ||
    !title.toLowerCase().startsWith(start.toLowerCase())
  )
    return null;
  const m = /^\s*[-–—~·:]\s*(?=\S)/.exec(title.slice(start.length));
  return m ? title.slice(start.length + m[0].length).trim() : null;
}

/** A song's title as it should read, with what the title says about its number and its artist. */
export function cleanTitle(
  title: unknown,
  of: { artist: string | null; album: string | null; publisher: string }
): { title: string; artist: string | null; track?: number } {
  let { artist } = of;
  let t = line(title);
  if (isAudioName(t)) t = nameOfFile(t);
  if (!/\s/.test(t)) t = t.replace(/_+/g, ' ');
  // "Album · 07 Title": the album can have been renamed since.
  const inAlbum =
    // (A set of several: "Album — CD2 · 07 Title".)
    after(t, of.album)?.replace(
      /^(cd|dis[ck]) ?\d+\s*[-–—~·:]\s*(?=\S)/i,
      ''
    ) ??
    /^.{2,} · (?=\d{1,3} \S)(.+)$/.exec(t)?.[1] ??
    null;
  const numbered = withoutNumber(inAlbum ?? t, inAlbum !== null);
  t = numbered.title;
  // Published as a whole album, by a publisher given as the artist: "Album · 3 Artist - Title".
  if (
    (!artist ||
      (inAlbum !== null && folded(artist) === folded(of.publisher))) &&
    SPLIT.test(t)
  ) {
    const [first, ...rest] = t.split(SPLIT);
    const named = cleanArtist(first);
    if (named && rest.join('').trim()) {
      artist = named;
      t = rest.join(' - ').trim();
    }
  }
  t = after(t, artist) ?? after(t, 'Various Artists') ?? t;
  return {
    title: t,
    artist,
    ...(numbered.track ? { track: numbered.track } : {}),
  };
}

/** A title from an identifier, for a song listed without one ("earbump_song_blast_off_x1Y2z3A4"). */
export function titleOfId(identifier: string): string {
  const t = identifier
    .replace(/^(earbump|enjoymusic)_song_/, '')
    .replace(/_[a-z0-9]{8}$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return line(t ? t[0].toUpperCase() + t.slice(1) : identifier);
}

const BOOKS =
  'genesis|exodus|leviticus|numbers|deuteronomy|joshua|judges|ruth|samuel|kings|chronicles|ezra|nehemiah|esther|job|psalms?|proverbs|ecclesiastes|isaiah|jeremiah|ezekiel|daniel|hosea|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|hebrews|james|peter|jude|revelation';
const TALK = new RegExp(
  // ("Podcas": Q-Share's titles are cut after 50 letters.)
  `\\bpodcas(t|ts|ting)?\\b|\\baudio ?books?\\b|\\bh[oö]rb[uü]ch|\\bspoken word\\b|\\bbook chapter\\b|\\bsermons?\\b|\\baudio commentary\\b|\\bpimsleur\\b|\\bglossika\\b|\\blanguage (course|lessons?)\\b|\\baudio recording of chapter\\b|\\bbardsfm\\b|\\bcorbett report\\b|\\b(${BOOKS})( chapter)? \\d+( \\d+)?$|^(chapter|kapitel) \\d+\\b|\\binterview with\\b|\\bnews ?letter\\b|\\bwhat on earth is happening\\b|\\bfirst book\\b`
);
/** Words that are said of speech and of radio shows with music alike. */
const PERHAPS =
  /\b(episode|ep) ?\d+\b|\bchapter \d+$|\bspecial report\b|\bmike adams\b|\btalk show\b|\blecture\b/;
const MUSIC =
  /\b(mix|remix|dj|trance|house|techno|music|songs?|ost|soundtrack|album|live set|beats)\b/;

/** What is written about it says that somebody speaks: a podcast, an audiobook, a chapter of the Bible. */
export function isTalk(...texts: (string | null | undefined)[]): boolean {
  return texts.some((t) => {
    if (!t) return false;
    const f = t
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    return TALK.test(f) || (PERHAPS.test(f) && !MUSIC.test(f));
  });
}
