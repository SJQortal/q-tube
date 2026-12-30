// The genres of Music, and how the genres that Ear-Bump, Q-Music and Q-Share publish are read as
// them. These are not the categories of videos (../genres.ts). Pure, so it can be tested on its own.
import { genrePhrase, shownGenre } from '../genres.ts';
import type { Phrase } from '../i18n.ts';

/** In English. The categories of music videos (../genres.ts) have the same names, and their translations. */
const NAMES = {
  pop: 'Pop',
  rock: 'Rock',
  metal: 'Metal',
  punk: 'Punk',
  alternative: 'Alternative & Indie',
  electronic: 'Electronic & Dance',
  house: 'House',
  techno: 'Techno',
  trance: 'Trance',
  ambient: 'Ambient & Chill',
  hiphop: 'Hip-Hop',
  rnb: 'R&B & Soul',
  funk: 'Funk & Disco',
  jazz: 'Jazz',
  blues: 'Blues',
  classical: 'Classical',
  country: 'Country',
  folk: 'Folk & Songwriters',
  reggae: 'Reggae & Dub',
  latin: 'Latin',
  world: 'World',
  christian: 'Christian & Gospel',
  meditation: 'New Age & Meditation',
  soundtrack: 'Soundtracks',
  other: 'Other',
} as const;

/** A genre as it is kept and as it stands in an address. */
export type MusicGenre = keyof typeof NAMES;

/** All of them, in the order they are listed. */
export const MUSIC_GENRES = Object.keys(NAMES) as readonly MusicGenre[];

export const isMusicGenre = (g: unknown): g is MusicGenre =>
  typeof g === 'string' && Object.hasOwn(NAMES, g);

/** The name of a genre as it is shown. */
export const musicGenreName = (g: MusicGenre): string => shownGenre(NAMES[g]);
/** The same for a text that is kept (tp). */
export const musicGenrePhrase = (g: MusicGenre): Phrase =>
  genrePhrase(NAMES[g]);
/** Its English name, to look for in what people wrote or type: never shown. */
export const musicGenreNameEn = (g: MusicGenre): string => NAMES[g];

/** A song shows under at most this many. */
const MOST = 3;

/**
 * What a published genre can say, longest first where one name holds another ("trip hop" is no
 * hip-hop): what a line found is taken out of the text before the next one looks.
 */
const WORDS: readonly (readonly [RegExp, MusicGenre])[] = [
  [
    /\b(trip hop|chill ?hop|chill ?step|chill ?out|lo ?fi)( hip hop)?\b/g,
    'ambient',
  ],
  [
    /\b(christian|gospel|worship|religious|church)( (rock|pop|metal|music))?\b/g,
    'christian',
  ],
  [/\b(pop punk|punk rock)\b/g, 'punk'],
  [
    /\b(alternative|alt|indie|new wave|grunge|shoegaze|brit ?pop)( (rock|pop|metal|folk))?\b/g,
    'alternative',
  ],
  [/\b(traditional|gothic|synth|electro|dream|world|k|j) ?pop\b/g, 'pop'],
  [
    /\b(new age|mantras?|meditation|healing|kirtan|yoga|spiritual|bhakti|solfeggio)\b/g,
    'meditation',
  ],
  [/\b(hip hop|rap|trap|drill|boom bap)\b/g, 'hiphop'],
  [/\b(r ?(&|n|and) ?b|rnb|soul|motown)\b/g, 'rnb'],
  [/\b(blues)( rock)?\b/g, 'blues'],
  [
    /\b(folk|folklore|americana|singer songwriter|songwriter|acoustic)( rock)?\b/g,
    'folk',
  ],
  [
    /\b(neo ?classical|modern classical|classical( crossover)?|classic music|opera|orchestral?|baroque|symphon(y|ic))\b/g,
    'classical',
  ],
  [/\b(sound ?tracks?|film score|score|ost|musicals?)\b/g, 'soundtrack'],
  [/\b(heavy metal|metal ?core|death ?core|metal)\b/g, 'metal'],
  [/\b(punk|hardcore punk|ska)\b/g, 'punk'],
  [/\b(hard ?rock|classic rock|rock ?(n|and|&) ?roll|rock)\b/g, 'rock'],
  [/\b(psy ?trance|goa|trance)\b/g, 'trance'],
  [/\b(dub ?techno|techno|minimal)\b/g, 'techno'],
  [/\b(deep|progressive|tech|afro)? ?house\b/g, 'house'],
  [
    /\b(dub ?step|drum (&|n|and) bass|dnb|electronica?|electro|edm|dance|synth ?wave|hardcore|idm|breaks?|psybient|club|garage)\b/g,
    'electronic',
  ],
  [
    /\b(ambient|chill|down ?tempo|lounge|drone|sleep|relax(ing|ation)?|easy listening)\b/g,
    'ambient',
  ],
  [/\b(funk|disco)\b/g, 'funk'],
  [/\b(jazz|swing|big band)\b/g, 'jazz'],
  [/\b(country|bluegrass|western)\b/g, 'country'],
  [
    /\b(reggaeton|latino?|latin pop|bossa nova|salsa|bachata|cumbia|samba|tango|flamenco)\b/g,
    'latin',
  ],
  [/\b(reggae|dub|dancehall)\b/g, 'reggae'],
  [
    /\b(world ?wide|world( music)?|ethno|ethnic|traditional|celtic|afro ?beats?|african|indian|roots)\b/g,
    'world',
  ],
  [/\bpop\b/g, 'pop'],
  [
    /\b(other|comedy|kids|children s( music)?|holiday|experimental|instrumental)\b/g,
    'other',
  ],
];

const SPEECH =
  /\b(spoken word|podcasts?|audio ?books?|h[oö]rb[uü]ch|speech|lectures?|sermons?|talk( show)?|interviews?|news)\b/;

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}&]+/gu, ' ')
    .trim();

/** The published genre says it is speech, not music. */
export const isSpeechGenre = (text: string | null | undefined): boolean =>
  Boolean(text) && SPEECH.test(plain(text!));

/**
 * The genres a published one stands for ("Hard Rock, Blues Rock", "hip hop", "Rock & Metal"), in
 * the order they are written; none for "Uncategorized", a word nobody knows, or nothing.
 */
export function readMusicGenres(text: string | null | undefined): MusicGenre[] {
  if (!text) return [];
  let left = plain(text.slice(0, 300));
  const found: { at: number; genre: MusicGenre }[] = [];
  for (const [words, genre] of WORDS)
    left = left.replace(words, (word, ...rest) => {
      const at = rest.find((x) => typeof x === 'number') as number;
      if (!found.some((f) => f.genre === genre)) found.push({ at, genre });
      // The same length, so that the places of what follows stay right.
      return '.'.repeat(word.length);
    });
  const out = found.sort((a, b) => a.at - b.at).map((f) => f.genre);
  return (out.length > 1 ? out.filter((g) => g !== 'other') : out).slice(
    0,
    MOST
  );
}

/** Q-Share's own codes for kinds of music (`sub2:`). */
const QSHARE: Record<number, MusicGenre> = {
  30101: 'rock',
  30102: 'pop',
  30103: 'classical',
  30104: 'jazz',
  30105: 'electronic',
  30106: 'country',
  30107: 'hiphop',
  30108: 'blues',
  30109: 'rnb',
  30110: 'reggae',
  30111: 'folk',
  30112: 'metal',
  30113: 'world',
  30114: 'latin',
  30115: 'alternative',
  30116: 'punk',
  30117: 'soundtrack',
  30119: 'meditation',
  30120: 'classical',
};
export const qshareGenre = (code: number): MusicGenre | null =>
  QSHARE[code] ?? null;
