// The title of a podcast's episode: "Some Show | Ep. 12: Somebody Known - What it is about" as its
// show, its number, its guest and the rest. Pure, so it can be tested on its own.
import { folded, line } from '../music/text.ts';

/** What may be the name of a guest. */
export interface Named {
  name: string;
  /** The title says so ("Interview with …", "Guest: …", "Dr. …"), has it after a "with", or it only stands where a name often does. */
  how: 'said' | 'with' | 'stands';
  /** Of each one that the name is of: guestKeyOf. */
  keys: readonly string[];
}
export interface EpisodeTitle {
  /** What stands before the number or the first bar: perhaps the show's name. */
  show: string | null;
  /** The show's partKeyOf; '' without one. */
  part: string;
  /** As it is written: "331", "3456a". */
  number: string | null;
  /** The best one first; none whose end is cut off. */
  guests: readonly Named[];
  /** It names somebody, also when the end of the name is cut off. */
  named: boolean;
  /** The title without the show and the number. */
  title: string;
  /** Its parts after the first bar that can be a show's name too (partKeyOf). */
  later: readonly string[];
}

/**
 * The title is only what the file is called, by a camera, a recorder or a downloader:
 * "2026-09-12 13-08-45", "VID 0042", "some_file_001_1080p", "talk.mp4".
 */
export const isFileName = (title: string): boolean => {
  const t = title.trim();
  return (
    !/\p{L}/u.test(t) ||
    /\.(?:mp4|m4v|mov|mkv|webm|avi|mp3|m4a|wav)$/i.test(t) ||
    /^(?:img|vid|mov|mvi|dsc|pxl|screen ?recording|whatsapp video)[\s_-]*\d/i.test(
      t
    ) ||
    /^(?=\S*(?:_|\d{4}))\S+$/.test(t)
  );
};

/** One show, however it is written: "The Some Show", "Some Podcast". */
export const partKeyOf = (name: string): string =>
  folded(name)
    .replace(/^the (?=.)/, '')
    .replace(/(?: (?:podcast|show))+$/, '');
/** What all titles of a show have of its name, as it is written: to search for them. */
export const shortName = (name: string): string =>
  name
    .replace(/^the\s+(?=\S)/i, '')
    .replace(/(?:\s+(?:podcast|show))+\s*$/i, '');

/** "Episode 12", "Ep. 12", "EP:7", "#12", "Podcast 12", "ABCD-012", "- 012 -". */
const NUMBER = new RegExp(
  [
    String.raw`(?<![\p{L}\p{N}])(?:episode|épisode|episodio|eps?|folge|odcinek|odc|saade|выпуск)\s*[.:#№-]*\s*(\d{1,5}[a-z]?)(?![\p{L}\p{N}])`,
    String.raw`(?<![\p{L}\p{N}&])#\s?(\d{1,5}[a-z]?)(?![\p{L}\p{N}])`,
    String.raw`(?<=podcast\s)(\d{1,4})(?![\p{L}\p{N}])`,
    String.raw`(?<=^.{2,60}\s[-–—]\s)(\d{2,4})(?=\s[-–—]\s)`,
    String.raw`(?<=(?:^|\s)(?!COVID)[A-Z]{3,8}-)(\d{2,4})(?!\d)`,
  ].join('|'),
  'iu'
);
/** Signs that stand between a show, a number and a title. */
const EDGE = /^[\s|:;,.\-–—•·)\]]+|[\s|:;,\-–—•·([]+$/gu;
const trimmed = (text: string): string => text.replace(EDGE, '').trim();
/** Parts of a title: bars, and dashes with spaces around them. */
const PARTS = /\s*\|\s*|\s+[-–—]\s+/u;

const wordsIn = (text: string): number =>
  text.split(/\s+/).filter(Boolean).length;
/** Short enough to be the name of a show. */
const isName = (text: string): boolean =>
  text.length >= 2 && text.length <= 60 && wordsIn(text) <= 8;

/** Before a name: "Dr.", "Lt. Col.", "Prof.". */
const RANK =
  '(?:(?:Dr|Prof|Professor|Lt|Col|Colonel|Gen|General|Maj|Major|Cpt|Capt|Captain|Sgt|Amb|Ambassador|Sen|Senator|Rep|Gov|Judge|Fr|Father|Rev|Sir|Mr|Mrs|Ms)\\b\\.?\\s*)*';
const NAME = `${RANK}\\p{Lu}[\\p{L}'’.-]*(?:\\s+(?:"[^"]{2,20}"|(?:van|von|de|der|den|la|le|bin|ibn|al|el|di|da|del|du)|\\p{Lu}[\\p{L}'’.-]*)){1,4}`;
const NAMES = `${NAME}(?:\\s*(?:&|and|x|,)\\s*${NAME})?`;
/** Who is asked: before all others that a title names. */
const ASKED = new RegExp(
  `(?:^|[\\s([|])(?:[Ii]nterview|INTERVIEW|[Cc]onversation|CONVERSATION)s?\\s+(?:[Ww]ith|WITH|[Ww]/)\\s*(${NAME})`,
  'u'
);
/** With whom somebody talks. */
const SAID = new RegExp(
  `(?:^|[\\s([|])(?:[Ff]eat\\.?|[Ff]t\\.?|[Ff]eaturing|[Gg]uests?:?|[Ii]nterviews?:?|INTERVIEW:?|[Tt]alks? to|[Ss]peaks with|[Jj]oined by)\\s+(${NAME})`,
  'u'
);
const WITH = new RegExp(
  `(?:^|[\\s([|])(?:[Ww]ith\\s|WITH\\s|[Ww]/)\\s*(${NAME})`,
  'u'
);
/** "Somebody Known: what it is about", or nothing but the name. */
const FIRST = new RegExp(`^(${NAMES})\\s*(?::|$|\\s[-–—|]\\s)`, 'u');
/** "What it is about | Somebody Known". */
const LAST = new RegExp(`\\|\\s*(${NAMES})\\s*$`, 'u');
/** The node lists only the beginning of a title: one this long may have lost the end of a name. */
const CUT = 48;
const NONE: readonly string[] = [];
/** Words that are in no name of a person. */
const NO_NAME = new Set(
  `a about after against ai all america american an and are army as at attack bank banks battle best big bitcoin
black book breaking bible border bombs brain brics britain cancer ceasefire chapter china christmas civil climate clip congress conspiracy
covid crash crisis crypto cult day days dead death debate deep democrats diet digital discussion diy doctor dollar economy election elite emergency empire end
energy epstein eu europe evil exclusive exposed fake farm fbi fed federal files final finance first flat food for free freedom from full fuel future gas gaza genocide
german germany global god gold government great greater greenland guest half happy hamas has have health hezbollah history holy home hour how i ice in intel interview introduction iran iranian
is islam israel israeli it jesus jfk killer king kingdom last law law lebanon left life live london love man market markets marines mass matrix media medical medicine mental middle military mind missile missiles money moon
moral more morning mossad my mystery nato natural navy new news night no north not now nuclear nuke of oil old on one open operation or orders part peace pentagon people plan podcast police
political politics power premiere president prison private property proof psyop public qortal question questions reaction real red report republic republicans reset review revolution right rise russia russian russians science secret secrets self
series show silver sleep social society south space special spiritual state states status stock stop story strait strike strikes summit supreme syria system tariffs tax team tech technology terror the these this time to
today top total trade trailer trump truth trust tucker ufo uk ukraine ukrainian un update us usa vaccine vaccines vatican video vietnam war warning wars was wall water we week weekly welcome west western what
when where white who whole why will with woman women world year yemen you young your zionism zionist
asks asking warns warned returning returns drops makes takes grows blow blows must want wants recognizes cracks reacts explains exposes
reveals says tells hear goes panics isolated completed fda cia maga maha tv ep episodes mini doc under clear victory disease therapy syndrome symptoms
almost every highest author insider effect addresses doctrine point immigration influencers
skill skills meditation guided affirmations realities detox logos nation retreat weekend method guide lesson course fear logic theory hope love heart body monk
summit sponsor podcast episode season extra emergency livestream stream recap highlights bonus announcement compilation`.split(
    /\s+/
  )
);
/** What a person is called before the name: the same person without it. */
const TITLES = new Set(
  `dr prof professor lt ltcol col colonel gen general maj major cpt capt captain sgt amb ambassador sen senator rep gov governor
judge fr father rev pastor sir mr mrs ms chief sheriff cardinal fmr former marine mit comic independent journalist diplomat`.split(
    /\s+/
  )
);
/** Only somebody is called that; "General" and "Major" begin other things too. */
const SURE = new Set(
  'dr prof professor lt ltcol col colonel cpt capt sgt amb ambassador sen senator cardinal sheriff pastor'.split(
    ' '
  )
);
const AFTER = new Set('jr sr ii iii phd md'.split(' '));
const SHOUTED = /^(?:Mc|Mac|De|Di)?[\p{Lu}\p{M}'’.-]+$/u;
/** Two capitals can be somebody's ("JD Known"), more are the ones of an office or a movement. */
const LOUD = /^\p{Lu}{3,}[.:]?$/u;
/** The words of a name without ranks and the initials in its middle, as they are written. */
function wordsOfName(name: string): string[] {
  const all = name.split(/\s+/).filter(Boolean);
  const words = [...all];
  while (words.length > 1 && TITLES.has(folded(words[0]).replace(/ /g, '')))
    words.shift();
  while (words.length > 2 && AFTER.has(folded(words.at(-1)!))) words.pop();
  return words
    .flatMap((w, i) => {
      // "R.Known" is an initial and a name.
      const [, a, b] = /^(\p{Lu}\.)(\p{Lu}\p{L}+.*)$/u.exec(w) ?? [];
      return a && i > 0 ? [a, b] : [w];
    })
    .filter(
      (w, i, list) => i === 0 || i === list.length - 1 || folded(w).length !== 1
    );
}
/** A guest's name to look for: without ranks and middle initials. */
export const plainName = (name: string): string => wordsOfName(name).join(' ');
/** One guest, however the name is written. */
export const guestKeyOf = (name: string): string => folded(plainName(name));
/** "Somebody Known & Another One" are two. */
export const guestsOf = (guest: string): string[] =>
  guest.split(/\s*(?:&|,)\s*|\s+(?:and|x)\s+/).filter(Boolean);
/** A rank before it says that it is a person. */
const hasRank = (name: string): boolean =>
  name
    .split(/\s+/)
    .slice(0, -1)
    .some((w, i, before) =>
      before
        .slice(0, i + 1)
        .every((x) => TITLES.has(folded(x).replace(/ /g, '')))
        ? SURE.has(folded(w).replace(/ /g, ''))
        : false
    );
/** Shouted as a whole: that says nothing about whether it is a name. */
export const isShouted = (name: string): boolean =>
  name.split(/\s+/).every((w) => SHOUTED.test(w));

function cleanGuest(text: string | undefined): string | null {
  if (!text) return null;
  const t = trimmed(line(text, 80)).replace(/\s+(?:and|x|&)$/i, '');
  // What is somebody's is no person ("Somebody's Endgame").
  if (/\p{L}(?:['’]s|n['’]t)(?![\p{Ll}])/iu.test(t)) return null;
  const words = folded(t).split(' ');
  if (words.length < 2 || words.some((w) => NO_NAME.has(w))) return null;
  const own = wordsOfName(t);
  if (own.length < 2) return hasRank(t) ? t : null;
  // "Making Something", "SOME News".
  if (/^\p{L}{3,}ing$/iu.test(own[0])) return null;
  if (own.some((w) => LOUD.test(w)) && !own.every((w) => SHOUTED.test(w)))
    return null;
  return t;
}
/** Whom (a part of) a title names, the best first. `complete`: nothing of it is cut off. */
export function namedIn(
  title: string,
  complete = title.length < CUT
): Pick<EpisodeTitle, 'guests' | 'named'> {
  const found = (
    [
      [ASKED, 'said'],
      [FIRST, 'stands'],
      [SAID, 'said'],
      [WITH, 'with'],
      [LAST, 'stands'],
    ] as const
  ).flatMap(([pattern, how]) => {
    const written = pattern.exec(title)?.[1];
    const name = cleanGuest(written);
    if (!written || !name) return [];
    const cut = !complete && title.endsWith(written);
    return [{ name, how: hasRank(name) ? ('said' as const) : how, cut }];
  });
  return {
    guests: found
      .filter((x) => !x.cut)
      .map(({ name, how }) => ({
        name,
        how,
        keys: guestsOf(name).map(guestKeyOf),
      })),
    named: found.length > 0,
  };
}

/**
 * What a title says when it is one of an episode. A title of anything else comes back with its parts
 * too. `complete`: nothing of it is cut off. `known`: the partKeyOf a show that one of its parts names.
 */
export function splitEpisodeTitle(
  text: string,
  complete = false,
  known?: string
): EpisodeTitle {
  const whole = line(text, 300).replace(
    /[\u{1d400}-\u{1d7ff}！-～]+/gu,
    (letters) => letters.normalize('NFKC')
  );
  const m = NUMBER.exec(whole);
  let show: string | null = null;
  let number: string | null = null;
  let title = whole;
  if (m) {
    number = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5]).toLowerCase();
    const before = trimmed(whole.slice(0, m.index));
    const after = trimmed(whole.slice(m.index + m[0].length));
    const parts = before.split(PARTS).map(trimmed).filter(Boolean);
    const last = parts.at(-1) ?? '';
    if (parts.length && isName(last)) show = last;
    // "What it is about | Some Show Ep. 12": the title came first.
    const rest = parts.slice(0, -1).filter((x) => !isName(x) || !after);
    title = after || (show ? rest.join(' - ') : before) || whole;
  } else {
    const bar = /^(.{2,60}?)\s*\|\s*(?=\S)/u.exec(whole);
    if (bar && isName(trimmed(bar[1]))) {
      show = trimmed(bar[1]);
      title = whole.slice(bar[0].length).trim();
    }
  }
  // "What it is about | Some Show": known by its other episodes.
  if (known && (show === null || partKeyOf(show) !== known)) {
    const parts = barsOf(whole);
    const at = parts.findIndex((x) => partKeyOf(withoutNumber(x)) === known);
    if (at >= 0) {
      show = withoutNumber(parts[at]);
      title = parts.filter((_, i) => i !== at).join(' | ') || whole;
    }
  }
  return {
    show,
    part: show === null ? '' : partKeyOf(show),
    number: number?.replace(/^0+(?=\d)/, '') ?? null,
    title,
    later: whole.includes('|')
      ? barsOf(whole).slice(1).map(withoutNumber).filter(isName).map(partKeyOf)
      : NONE,
    ...namedIn(title, complete || whole.length < CUT),
  };
}

const withoutNumber = (part: string): string =>
  trimmed(part.replace(NUMBER, ' '));
const barsOf = (whole: string): string[] =>
  whole
    .split(/\s*\|\s*/)
    .map(trimmed)
    .filter(Boolean);
