// The title of a podcast's episode: "Some Show | Ep. 12: Somebody Known - What it is about" as its
// show, its number, its guest and the rest. Pure, so it can be tested on its own.
import { folded, line } from '../music/text.ts';

export interface EpisodeTitle {
  /** What stands before the number or the first bar: perhaps the show's name. */
  show: string | null;
  /** As it is written: "331", "3456a". */
  number: string | null;
  guest: string | null;
  /** It names somebody, also when the end of the name is cut off. */
  named: boolean;
  /** The title without the show and the number. */
  title: string;
}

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
/** With whom somebody talks. */
const WITH = new RegExp(
  `(?:^|[\\s([|])(?:(?:[Ww]ith|WITH|[Ww]/|[Ff]eat\\.?|[Ff]t\\.?|[Ff]eaturing|[Gg]uest:?|[Ii]nterviews?:?|INTERVIEW:?|[Tt]alks? to|[Jj]oined by)\\s*(?:[Ww]ith|WITH|[Ww]/)?)\\s*(${NAME})`,
  'u'
);
/** "Somebody Known: what it is about", or nothing but the name. */
const FIRST = new RegExp(
  `^(${NAME}(?:\\s*(?:&|and|x|,)\\s*${NAME})?)\\s*(?::|$|\\s[-–—|]\\s)`,
  'u'
);
/** The node lists only the beginning of a title: one this long may have lost the end of a name. */
const CUT = 48;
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
skill skills meditation guided affirmations realities detox logos nation retreat weekend method guide lesson course fear logic theory hope love heart body monk
summit sponsor podcast episode season extra emergency livestream stream recap highlights bonus announcement compilation`.split(
    /\s+/
  )
);
const cleanGuest = (text: string | undefined): string | null => {
  if (!text) return null;
  const t = trimmed(line(text, 80)).replace(/\s+(?:and|x|&)$/i, '');
  const words = folded(t).split(' ');
  if (words.length < 2 || words.some((w) => NO_NAME.has(w))) return null;
  return t;
};

/**
 * What a title says when it is one of an episode. A title of anything else comes back with its parts
 * too. `complete`: nothing of it is cut off.
 */
export function splitEpisodeTitle(
  text: string,
  complete = false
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
  const ends = (name: string) =>
    !complete && whole.length >= CUT && whole.endsWith(name);
  const names = [FIRST.exec(title)?.[1], WITH.exec(whole)?.[1]].filter(
    (x) => cleanGuest(x) !== null
  );
  const guest = names.find((x) => x && !ends(x));
  return {
    show,
    number: number?.replace(/^0+(?=\d)/, '') ?? null,
    guest: cleanGuest(guest),
    named: names.length > 0,
    title,
  };
}
