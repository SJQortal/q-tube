// Which of Q-Tube's videos are podcasts and interviews, and the shows they are of. The categories
// for them are new: older videos are known by what their titles and descriptions say, and by the
// numbers and guests in the titles of a show. Pure, so it can be tested on its own.
import {
  genresOf,
  INTERVIEW,
  MOVIES,
  MUSIC,
  PODCAST,
  SERIES,
  type Filed,
} from '../genres.ts';
import { folded } from '../music/text.ts';
import {
  guestKeyOf,
  guestsOf,
  isFileName,
  isShouted,
  namedIn,
  splitEpisodeTitle,
  type EpisodeTitle,
  type Named,
} from './title.ts';

export { partKeyOf } from './title.ts';

/** What is read of a video. */
export interface PodcastRow {
  v: Filed & {
    name: string;
    title: string;
    metadataId: string;
    created: number;
    /** The app that it is an episode of, too, and the id it has there. */
    source?: 'subwire';
    sourceId?: string;
    /** What it is called there, where that is not the title here, and what it says of it in a line. */
    sourceTitle?: string;
    sourceAbout?: string;
  };
  /** The beginning of its description. */
  about: string;
}

/**
 * The title that an episode has in Podcasts: the one of its video, as everywhere, but of a video that
 * is only called like a file the one that its publisher gave the episode.
 */
export const titleIn = ({ title, sourceTitle }: PodcastRow['v']): string =>
  sourceTitle && isFileName(title) ? sourceTitle : title;
/** The whole of it: the node lists only the beginning of a long one. `there`: the whole `sourceTitle`. */
export const wholeTitle = (
  v: PodcastRow['v'],
  ofVideo: string | null | undefined,
  there?: string | null
): string => (titleIn(v) === v.title ? ofVideo : there) || titleIn(v);
/** What the episode is called in the app that it comes from, where that stands nowhere else. */
export const otherTitle = (v: PodcastRow['v']): string | null =>
  v.sourceTitle && titleIn(v) !== v.sourceTitle ? v.sourceTitle : null;

export interface Episode<R extends PodcastRow = PodcastRow> {
  row: R;
  /** Its show's: showKeyOf. */
  show: string;
  /** Without the show's name and the number. */
  title: string;
  number: string | null;
  /** As most titles write the name. */
  guest: string | null;
  /** The show that the title names (partKeyOf), when its name is left out of `title`. */
  names: string | null;
  /** Somebody is asked, or talks with the host. */
  interview: boolean;
}

export interface Show<R extends PodcastRow = PodcastRow> {
  key: string;
  channel: string;
  /** Which of the channel's shows (partKeyOf); '' for a channel that is one show. */
  part: string;
  title: string;
  /** It is a show; false for the podcasts of a channel that are of none. */
  named: boolean;
  /** The newest first. */
  episodes: Episode<R>[];
}

export interface Podcasts<R extends PodcastRow = PodcastRow> {
  /** The newest first. */
  episodes: Episode<R>[];
  /** The one with the newest episode first. */
  shows: Show<R>[];
  people: People;
}

// ---------------------------------------------------------------- what a video says of itself

/** Published as a film, a series, a cartoon, music, for children or a game: no podcast by its words alone. */
const NEVER: ReadonlySet<number> = new Set([
  MOVIES,
  SERIES,
  MUSIC,
  6,
  11,
  15,
  24,
  25,
]);

// All of these read small letters.

/** The name of a podcast in a title, not a title about what somebody said in one. */
const PODCAST_TITLE =
  /(?:^|[|:–—-]\s*|\bthe )(?:[\p{L}\p{N}'’&.!]+\s+){0,6}#?\p{L}*podcast\b(?=\s*(?:$|[|:;,.!–—\-([#"“]|\d|ep\b|episode\b|with\b|w\/|feat|ft\b))|\bpodcast\s*(?:#|ep\b|ep\.|episode|\d)/u;
/** A description that says of the video itself that it is one. */
const PODCAST_ABOUT = new RegExp(
  [
    String.raw`\b(?:on|in|to) (?:this|today['’]?s|the latest|our latest|a new)(?: [\p{L}-]+){0,4} (?:episode|edition|installment)\b[^.!?\n]{0,60}\bpodcast\b`,
    String.raw`\b(?:this|today['’]?s) (?:\p{L}+ )?podcast(?: (?:episode|guest|interview|discussion|conversation))?\b(?! (?:is )?(?:sponsor|brought))`,
    String.raw`^[^\p{L}\p{N}]*(?:episode|ep\.?|#)\s*#?\d+ (?:of|from) [^.!?\n]{0,60}\bpodcast\b`,
    String.raw`\bin this (?:conversation|interview|discussion),? \p{L}`,
    String.raw`\bpodcast (?:series|show) (?:with|by|hosted)\b`,
    String.raw`\bin (?:this|today['’]?s|the latest)[^.!?\n]{0,40}\bepisode (?:of [^.!?\n]{2,50}\b(?:show|talks|podcast)\b|with \p{L})`,
  ].join('|'),
  'u'
);
const INTERVIEW_WORD =
  /interview|intervjuu|conversation|down with|entrevista|wywiad|rozmowa|интервью/;
/** A title that says that somebody is interviewed. */
const INTERVIEW_TITLE =
  /^(?:\W*(?:exclusive|full|live|rare|new|video|part \d+)\W+)*interview(?:s|ed)?\b(?! (?:tips|questions|skills|prep))|\b(?:interviews|interviewed by|interview (?:with|w\/|of|by)|full interview|in conversation with|a conversation with|conversations? (?:with|between)|sits? down with|entrevista|wywiad z|rozmowa z|intervjuu)(?![\p{L}\p{N}])|интервью|(?:^|[|:–—-]\s*)(?:the )?(?:\p{L}[\p{L}.'’-]+ ){1,4}interview\s*(?:$|[|:–—\-([])/u;
/** … or that there was one, somewhere. */
const INTERVIEW_TOLD =
  /\b(?:in|after|since|during|from|on|to|his|her|their|cnn|fox|bbc|msnbc|nbc|cbs|abc|first|final|last|latest|recent|explosive|leaked|unaired|resurfaced|viral|street|job|disastrous|trainwreck|car crash|\d) interviews?\b|\binterviews? (?:to|goes|gone|turns|ends|reaction|clip|backfires?|exposes?|about)\b|\b(?:reacts?|reaction|responds?|response) to\b/;
/** Signs of people talking with each other, or of a show that goes on: enough beside others. */
const TALK_ABOUT =
  /\bpodcast\b|\b(?:in this|this is an?|we present an|pleased to present an|an exclusive|today['’]?s) (?:\p{L}+ )?interview\b|\b(?:i|we) (?:interview|sit down with|speak with|talk with|am joined by|are joined by)\b|\bjoins (?:me|us)\b|\bjoins [\p{L}. ]{3,40} (?:to (?:discuss|talk|explain|break|explore|unpack|describe|share|reveal)|for an?)\b|\b(?:my|our|special|today['’]?s) guests?\b|\bs[ia]ts? down with\b|\bspeaks with\b|\bin this conversation\b|\bfirst part of (?:the|this|our|my) conversation\b/u;
const EPISODE_ABOUT =
  /\bin (?:this|today['’]?s|the latest)[^.!?\n]{0,40}\bepisode\b|\bfull episode\b|\bthank you for listening\b|\bfull show notes\b/;
/** Trailers and short pieces of one, and what is said about one. */
const PIECE =
  /\bclip (?:is )?from\b|\b(?:check out|watch|see|hear|listen to) the (?:full|whole|entire) (?:episode|podcast|interview|conversation|show)\b[^.!?\n]{0,40}\bhere\b|\blinks? to (?:the|this) (?:full|whole|entire) (?:episode|podcast|interview|conversation|show)\b|\b(?:official )?(?:trailer|teaser|preview)\b|\bshorts?\b\s*$|#shorts?\b/;
const PODCAST_TOLD =
  /\bpodcast(?:s|ers?)? (?:is|was|gets?|hosts?|bros?|clip|network|app|studio|equipment|setup)\b/;

const filedAs = (
  v: PodcastRow['v']
): 'podcast' | 'interview' | 'never' | null => {
  const ids = genresOf(v);
  if (ids.includes(PODCAST)) return 'podcast';
  if (ids.includes(INTERVIEW)) return 'interview';
  // (Its publisher calls it an episode there, whatever the video is filed as.)
  if (v.source) return 'podcast';
  return ids.some((id) => NEVER.has(id)) || NEVER.has(v.category ?? 0)
    ? 'never'
    : null;
};

interface Read<R extends PodcastRow> {
  row: R;
  t: EpisodeTitle;
  /** Whom the whole title names: for one whose first part is no show's name. */
  inAll: readonly Named[];
  /** Both, without the name of a show: what the titles say of who is somebody. */
  names: readonly Named[];
  filed: 'podcast' | 'interview' | null;
  /** 2: it says that it is a podcast or an interview, 1: that people talk in it, or that it is an episode. */
  sure: 0 | 1 | 2;
  interview: boolean;
  piece: boolean;
}

/** Reading takes a while for thousands of them, and what was read of one stays. */
const reads = new WeakMap<PodcastRow, Read<PodcastRow> | null>();
function read<R extends PodcastRow>(row: R): Read<R> | null {
  let x = reads.get(row);
  if (x === undefined) reads.set(row, (x = readNow(row)));
  return x as Read<R> | null;
}
/** Reads for `ms` milliseconds, from one of them on; returns where to go on (their number: done). */
export function readSome(
  rows: readonly PodcastRow[],
  from: number,
  ms: number
): number {
  const until = performance.now() + ms;
  let i = from;
  do
    for (const end = Math.min(rows.length, i + 25); i < end; i++) read(rows[i]);
  while (i < rows.length && performance.now() < until);
  return i;
}

function readNow(row: PodcastRow): Read<PodcastRow> | null {
  const filed = filedAs(row.v);
  if (filed === 'never') return null;
  const named = titleIn(row.v);
  const title = named.toLowerCase();
  const about = row.about
    .replace(/<[^>]*>|&nbsp;|https?:\S+/g, ' ')
    .toLowerCase();
  const piece =
    PIECE.test(title) || PIECE.test(about) || PODCAST_TOLD.test(title);
  // The simple tests first: hardly any title has these words.
  const interview =
    INTERVIEW_WORD.test(title) &&
    INTERVIEW_TITLE.test(title) &&
    !INTERVIEW_TOLD.test(title);
  const podcast =
    (title.includes('podcast') && PODCAST_TITLE.test(title)) ||
    (/podcast|episode|in this/.test(about) && PODCAST_ABOUT.test(about));
  const [talk, episode] = [TALK_ABOUT.test(about), EPISODE_ABOUT.test(about)];
  const t = splitEpisodeTitle(named);
  const inAll = t.show === null ? t.guests : namedIn(named).guests;
  return {
    row,
    t,
    inAll,
    // (A show can be called like somebody.)
    names: (inAll === t.guests ? inAll : [...t.guests, ...inAll]).filter(
      (n) => n.name !== t.show
    ),
    filed,
    sure:
      interview || podcast || (talk && episode) ? 2 : talk || episode ? 1 : 0,
    interview: interview || filed === 'interview',
    piece,
  };
}

// ---------------------------------------------------------------- guests

/** The people that the titles of all these videos name. */
export interface People {
  /** By their guestKeyOf: how many titles have them. */
  seen: ReadonlyMap<string, number>;
  /** Their first names: true when several have it, or who has. */
  first: ReadonlyMap<string, string | true>;
  /** Their names as they are shown. */
  written: ReadonlyMap<string, string>;
}
const NOBODY: People = {
  seen: new Map(),
  first: new Map(),
  written: new Map(),
};

const firstName = (key: string): string => key.split(' ', 1)[0];

/** All steps of it, one after the other. */
function atOnce<T>(steps: Generator<undefined, T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

function* peopleIn(
  lists: Iterable<readonly Read<PodcastRow>[]>,
  before: People
): Generator<undefined, People> {
  const seen = new Map(before.seen);
  const first = new Map(before.first);
  // (The same video published twice is one title.)
  const last = new Map<string, string>();
  let n = 0;
  for (const list of lists)
    for (const { row, names } of list) {
      if (++n % 500 === 0) yield;
      for (const { name, how, keys } of names)
        for (const key of keys) {
          if (last.get(key) !== row.v.title)
            seen.set(key, (seen.get(key) ?? 0) + 1);
          last.set(key, row.v.title);
          const sure = how === 'said';
          if (!key.includes(' ') || (!sure && isShouted(name))) continue;
          if (!sure && seen.get(key)! < SEEN) continue;
          const had = first.get(firstName(key));
          if (had === undefined) first.set(firstName(key), key);
          else if (had !== key) first.set(firstName(key), true);
        }
    }
  return { seen, first, written: before.written };
}

/** The description has the name, as one writes a person's. */
function isToldOf(name: string, { v, about }: PodcastRow): boolean {
  // Many begin with the title, or have it after the date and the source.
  const begins = v.title.slice(0, 24);
  const at = about.split(begins).join('\0').indexOf(name);
  if (at < 0) return false;
  const text = about.split(begins).join('\0');
  const from = text.lastIndexOf('\0', at);
  // (Not the title of a book.)
  return (
    (from < 0 || at - from > v.title.length - begins.length) &&
    !/["“„«‘]$/.test(text.slice(0, at))
  );
}

/** In so many titles it is somebody's name; in a show that talks with guests two are enough. */
const SEEN = 3;
/** What the titles say of a name: another person has this first name, too; this many titles have the name. */
const saidOf = (key: string, { seen, first }: People): 0 | 1 | 2 | 3 => {
  const who = first.get(firstName(key));
  if (who !== undefined && who !== key) return 3;
  const n = seen.get(key) ?? 0;
  return n >= SEEN ? 2 : n === 2 ? 1 : 0;
};
/** Who is the guest: when in doubt, nobody. `talks`: many titles of the show name one. */
function guestOf<R extends PodcastRow>(
  x: Read<R>,
  names: readonly Named[],
  channel: string,
  talks: boolean,
  people: People
): Named | null {
  const isSomebody = ({ name, how, keys }: Named): boolean =>
    how === 'said' ||
    // "… with Somebody", where people talk with each other.
    (how === 'with' && (talks || x.sure === 2 || x.interview)) ||
    keys.some((key) => {
      const said = saidOf(key, people);
      if (said === 3) return true;
      // "Some Name | What it is about" may be a show, and those are in the description too.
      if (x.t.show === name) return false;
      return (
        (!isShouted(name) && said >= (talks ? 1 : 2)) ||
        guestsOf(name).some((one) => isToldOf(one, x.row))
      );
    });
  return (
    names.find((n) => notHost(n.name, channel) !== null && isSomebody(n)) ??
    null
  );
}

/** The spelling most titles have, without those in capitals. */
function writtenIn(times: Iterable<GuestTimes>, before: People): People {
  const all: GuestTimes = new Map();
  for (const some of times)
    for (const [key, of] of some) {
      const sum = all.get(key);
      if (!sum) all.set(key, new Map(of));
      else for (const [name, n] of of) sum.set(name, (sum.get(name) ?? 0) + n);
    }
  const written = new Map(before.written);
  for (const [key, of] of all) {
    const had = written.get(key);
    if (had !== undefined && !isShouted(had)) continue;
    const [[name]] = [...of].sort(
      ([a, n], [b, m]) =>
        +isShouted(a) - +isShouted(b) || m - n || a.length - b.length
    );
    written.set(key, name);
  }
  return { ...before, written };
}
/** How often each guest (guestKeyOf) is written how. */
type GuestTimes = Map<string, Map<string, number>>;
function guestTimes(shows: readonly Show[]): GuestTimes {
  const times: GuestTimes = new Map();
  for (const { episodes } of shows)
    for (const { guest } of episodes)
      for (const name of guest ? guestsOf(guest) : []) {
        const key = guestKeyOf(name);
        const of = times.get(key) ?? new Map<string, number>();
        times.set(key, of.set(name, (of.get(name) ?? 0) + 1));
      }
  return times;
}
/** A guest's name as it is shown. */
const asWritten = (guest: string, { written }: People): string =>
  guestsOf(guest)
    .map((g) => written.get(guestKeyOf(g)) ?? g)
    .join(' & ');

// ---------------------------------------------------------------- shows

/** So many different numbers, or guests, make a show of what stands before them. */
const NUMBERS = 3;
const GUESTS = 5;
/** A channel whose descriptions say so often that people talk: then they do in each of those. */
const OFTEN = 5;
/** A documentary has a few numbered parts; a show goes on. */
const NUMBER_REACHED = 20;
/** A show talks with guests when so many of its titles name one. */
const WITH_GUESTS = 0.3;
const LATELY = 60;
/** A channel is a podcast when so many of its videos say that they are, or that people talk in them. */
const CHANNEL_TALKS = 0.4;
/** The same for one that calls itself a show. */
const SHOW_TALKS = 0.2;
/** The show a channel is, when so many of its episodes are of it. */
const CHANNEL_SHOW = 0.75;

/** What numbers stand after without being a show's name. */
const NO_SHOW =
  /^(?:live|livestream|stream|part|day|week|season|s\d+|chapter|lesson|vlog|video|update|episode|ep|special|qa|q a|ama|meditation|guided meditation|.*\bguided meditation|part \d.*)$/;

export const showKeyOf = (channel: string, part: string): string =>
  `${channel.toLowerCase()}/${part}`;

const noShows = new Map<string, boolean>();
const isNoShow = (part: string): boolean => {
  let is = noShows.get(part);
  if (is === undefined) noShows.set(part, (is = NO_SHOW.test(part)));
  return is;
};

/** So many titles with the same name before the bar make it a show's. */
const NAMED = 3;

const says = (channel: string): boolean => /podcast/i.test(channel);
/** Whether a channel is a podcast by all of its videos. */
function talksIn<R extends PodcastRow>(
  channel: string,
  list: readonly Read<R>[]
): boolean {
  const some = list.filter((x) => !x.piece);
  return (
    some.length >= GUESTS &&
    some.filter((x) => x.sure > 0 || x.filed).length / some.length >=
      (/show$/i.test(channel) ? SHOW_TALKS : CHANNEL_TALKS)
  );
}
const letters = (text: string): string => folded(text).replace(/ /g, '');
/** Whether a show has the channel's name ("Some Show" on "SomeShowTV"), or a word of it. */
const hasNameOf = (part: string, channel: string): boolean => {
  const [a, b] = [letters(part), letters(channel)];
  if (a.length >= 3 && (b.includes(a) || a.includes(b))) return true;
  return folded(part)
    .split(' ')
    .some(
      (w) => (w.length >= 5 || /\d/.test(w)) && w !== 'podcast' && b.includes(w)
    );
};

/** A guest who is not the channel itself. */
export const notHost = (
  guest: string | null,
  channel: string
): string | null => (guest && !hasNameOf(guest, channel) ? guest : null);

const most = <T>(list: readonly T[]): T | undefined => {
  const n = new Map<T, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};

const again = new WeakMap<PodcastRow, EpisodeTitle>();
/** The parts of the titles that name a show of the channel: a later one wins where the first is none. */
function withShows<R extends PodcastRow>(list: readonly Read<R>[]): Read<R>[] {
  const times = new Map<string, number>();
  for (const { part } of list.map((x) => x.t))
    if (part && !isNoShow(part)) times.set(part, (times.get(part) ?? 0) + 1);
  return list.map((x) => {
    if (!x.t.later.length) return x;
    const first = times.get(x.t.part) ?? 0;
    const later = x.t.later.find(
      (k) => (times.get(k) ?? 0) >= NAMED && times.get(k)! > first
    );
    if (later === undefined) return x;
    let t = again.get(x.row);
    if (t?.part !== later)
      again.set(x.row, (t = splitEpisodeTitle(titleIn(x.row.v), false, later)));
    return { ...x, t };
  });
}

/** One that is an episode, with its guest. */
interface Found<R extends PodcastRow> extends Read<R> {
  guest: Named | null;
  /** Its show talks with guests. */
  guested: boolean;
}

function channelsEpisodes<R extends PodcastRow>(
  channel: string,
  list: readonly Read<R>[],
  talks: boolean,
  people: People,
  why?: Map<R, string>
): Found<R>[] {
  const parts = new Map<string, Read<R>[]>();
  for (const x of list) {
    const k = x.t.part;
    const some = parts.get(k);
    if (some) some.push(x);
    else parts.set(k, [x]);
  }
  const often = list.filter((x) => x.sure > 0 && !x.piece).length >= OFTEN;
  return [...parts].flatMap(([part, some]) => {
    const named = isNoShow(part) ? '' : part;
    const numbers = new Set(some.flatMap((x) => x.t.number ?? []));
    const highest = Math.max(0, ...[...numbers].map((n) => parseInt(n, 10)));
    const guests = new Set(
      some.flatMap((x) => (x.t.guests.length ? x.t.guests[0].keys[0] : []))
    );
    const sure = some.filter((x) => x.sure === 2).length;
    const numbered =
      numbers.size >= NUMBERS &&
      (highest >= NUMBER_REACHED || (named !== '' && sure > 0));
    const guested =
      named !== '' &&
      guests.size >= GUESTS &&
      // (All of them, or the newest: older ones that come later do not take those away.)
      [some, some.slice(0, LATELY)].some(
        (of) => of.filter((x) => x.t.named).length / of.length >= WITH_GUESTS
      );
    const told = named !== '' && sure >= NUMBERS && sure / some.length >= 0.5;
    return some.flatMap((x) => {
      const guest = guestOf(x, x.t.guests, channel, guested || talks, people);
      // The guest's name is in the description too, where people talk.
      const met = () =>
        x.sure === 1 &&
        guest !== null &&
        folded(x.row.about).includes(guest.keys[0].split(' ').at(-1)!);
      const reason = x.filed
        ? 'filed'
        : x.piece
          ? null
          : x.sure === 2
            ? 'said'
            : talks
              ? 'channel'
              : numbered &&
                  x.t.number &&
                  (named || +x.t.number >= NUMBER_REACHED)
                ? 'number'
                : guested
                  ? 'guests'
                  : told
                    ? 'show'
                    : often && x.sure === 1
                      ? 'often'
                      : met()
                        ? 'guest'
                        : null;
      if (!reason) return [];
      why?.set(x.row, reason);
      return { ...x, guest, guested };
    });
  });
}

/** An episode with its whole title (wholeTitle). */
export function withTitle<R extends PodcastRow>(
  e: Episode<R>,
  ofVideo: string | null | undefined,
  there?: string | null
): Episode<R> {
  const title = wholeTitle(e.row.v, ofVideo, there);
  if (title === titleIn(e.row.v)) return e;
  const t = splitEpisodeTitle(title, true, e.names ?? undefined);
  // What stands before its first bar is no show's name.
  const whole = t.show !== null && e.names === null;
  const now = whole ? namedIn(title, true).guests : t.guests;
  return {
    ...e,
    title: whole ? title : t.title,
    number: whole ? e.number : (t.number ?? e.number),
    guest:
      e.guest ??
      now.find((n) => n.how !== 'stands' && notHost(n.name, e.row.v.name))
        ?.name ??
      null,
  };
}

const byDate = <R extends PodcastRow>(a: Episode<R>, b: Episode<R>): number =>
  b.row.v.created - a.row.v.created;

const isSame = (a: Episode, b: Episode): boolean =>
  a.show === b.show &&
  a.title === b.title &&
  a.number === b.number &&
  a.guest === b.guest &&
  a.names === b.names &&
  a.interview === b.interview;
/** The episode made of a row the last time: while it says the same, it stays the same object. */
const lastMade = new WeakMap<PodcastRow, { e: Episode; of: string }>();
/** `of`: the title of its show, which is searched in with it. */
function kept<R extends PodcastRow>(e: Episode<R>, of: string): Episode<R> {
  const old = lastMade.get(e.row);
  if (old?.of === of && isSame(old.e, e)) return old.e as Episode<R>;
  lastMade.set(e.row, { e, of });
  return e;
}

/** The shows of a channel's episodes: the one the channel is, or each that has some. */
function channelsShows<R extends PodcastRow>(
  channel: string,
  list: readonly Found<R>[],
  talks: boolean,
  people: People
): Show<R>[] {
  const times = new Map<string, number>();
  for (const { t } of list)
    if (t.part) times.set(t.part, (times.get(t.part) ?? 0) + 1);
  /** The show's name in a title, when others have it too, or it says what it is. */
  const nameOf = ({ t }: Read<R>) =>
    t.show &&
    !isNoShow(t.part) &&
    (times.get(t.part)! >= NAMED || /podcast/i.test(t.show))
      ? { name: t.show, part: t.part }
      : null;
  const names = list.flatMap((x) => nameOf(x) ?? []);
  const main = most(names.map((n) => n.part));
  const own = new Map<string, boolean>();
  const isOwn = (name: string) => {
    let is = own.get(name);
    if (is === undefined) own.set(name, (is = hasNameOf(name, channel)));
    return is;
  };
  const isOne =
    talks ||
    names.filter((n) => n.part === main || isOwn(n.name)).length >=
      names.length * CHANNEL_SHOW;
  const made = new Map<string, Show<R>>();
  for (const x of list) {
    const name = nameOf(x);
    const part = isOne || !name ? '' : name.part;
    let show = made.get(part);
    if (!show) {
      show = {
        key: showKeyOf(channel, part),
        channel: x.row.v.name,
        part,
        title: '',
        named: isOne || part !== '',
        episodes: [],
      };
      made.set(part, show);
    }
    // What stands before a bar stays, unless it is the show's name.
    const whole = x.t.show !== null && !name;
    const guest = whole ? guestOf(x, x.inAll, channel, talks, people) : x.guest;
    show.episodes.push({
      row: x.row,
      show: show.key,
      title: whole ? titleIn(x.row.v) : x.t.title,
      number: whole ? null : x.t.number,
      guest: guest?.name ?? null,
      names: name && name.part,
      interview: x.interview || (x.guested && guest !== null),
    });
  }
  for (const show of made.values()) {
    // The name that a channel's episodes have, when at least half of them have it.
    const of = names
      .filter((n) =>
        isOne ? n.part === main && /\s|.{8}/.test(n.name) : n.part === show.part
      )
      .map((n) => n.name);
    show.title =
      (show.part || (isOne && of.length >= list.length / 2)
        ? most(of)
        : undefined) ?? show.channel;
  }
  return [...made.values()];
}

/** What was made of a channel the last time: thousands of videos do not change when others come. */
interface Made {
  list: readonly Read<PodcastRow>[];
  /** saidOf of all names in it. */
  said: string;
  shows: readonly Show[];
  times: GuestTimes;
}
const lastOf = new Map<string, Made>();
const saidIn = (list: readonly Read<PodcastRow>[], people: People): string => {
  let said = '';
  for (const { names } of list)
    for (const { how, keys } of names)
      if (how !== 'said') for (const key of keys) said += saidOf(key, people);
  return said;
};
function* madeOf<R extends PodcastRow>(
  channel: string,
  all: readonly Read<R>[],
  isWhole: boolean,
  people: People,
  why?: Map<R, string>
): Generator<undefined, Made> {
  const id = `${isWhole} ${channel}`;
  const old = lastOf.get(id);
  const said = saidIn(all, people);
  if (
    !why &&
    old?.said === said &&
    old.list.length === all.length &&
    old.list.every((x, i) => x === all[i])
  )
    return old;
  const talks = says(channel) || (isWhole && talksIn(channel, all));
  // (One channel can have thousands of them.)
  const many = all.length > 300;
  if (many) yield;
  const titled = withShows(all);
  if (many) yield;
  const found = channelsEpisodes(channel, titled, talks, people, why);
  if (many) yield;
  const shows = found.length
    ? channelsShows(channel, found, talks, people)
    : [];
  if (many) yield;
  const made = { list: all, said, shows, times: guestTimes(shows) };
  lastOf.set(id, made);
  return made;
}

const lastFinished = new WeakMap<Show, Show>();
/** A show whose guests are written as everywhere, the newest episode first; the same object while it is the same. */
function finished<R extends PodcastRow>(
  show: Show<R>,
  people: People
): Show<R> {
  const episodes = show.episodes
    .map((e) =>
      kept(
        e.guest ? { ...e, guest: asWritten(e.guest, people) } : e,
        show.title
      )
    )
    .sort(byDate);
  const old = lastFinished.get(show);
  if (old?.episodes.every((e, i) => e === episodes[i])) return old as Show<R>;
  const now = { ...show, episodes };
  lastFinished.set(show, now);
  return now;
}

/**
 * The podcasts and interviews among these videos (given the newest first). `whole`: the channels
 * (small letters) all of whose videos are here, so that they can be judged by them. `before`: the
 * people that are known already.
 */
export function readPodcasts<R extends PodcastRow>(
  rows: readonly R[],
  whole?: ReadonlySet<string>,
  why?: Map<R, string>,
  before?: People
): Podcasts<R> {
  return atOnce(readingPodcasts(rows, whole, why, before));
}

/** The same in small steps: for thousands of videos while somebody scrolls. */
export function* readingPodcasts<R extends PodcastRow>(
  rows: readonly R[],
  whole: ReadonlySet<string> = new Set(),
  why?: Map<R, string>,
  before: People = NOBODY
): Generator<undefined, Podcasts<R>> {
  const channels = new Map<string, Read<R>[]>();
  let n = 0;
  for (const row of rows) {
    if (++n % 500 === 0) yield;
    const x = read(row);
    if (!x) continue;
    const key = row.v.name.toLowerCase();
    const list = channels.get(key);
    if (list) list.push(x);
    else channels.set(key, [x]);
  }
  yield;
  const known = yield* peopleIn(channels.values(), before);
  const made: Made[] = [];
  for (const [channel, all] of channels) {
    yield;
    made.push(yield* madeOf(channel, all, whole.has(channel), known, why));
  }
  yield;
  const people = writtenIn(
    made.map((m) => m.times),
    known
  );
  const shows: Show<R>[] = [];
  for (const m of made)
    for (const s of m.shows as readonly Show<R>[]) {
      yield;
      shows.push(finished(s, people));
    }
  yield;
  return {
    episodes: shows.flatMap((s) => s.episodes).sort(byDate),
    shows: shows.sort((a, b) => byDate(a.episodes[0], b.episodes[0])),
    people,
  };
}

/**
 * A show with all of its episodes: `rows` are its channel's videos (for one of several shows of a
 * channel, those with its name in their titles), `known` is what the list of podcasts has of it.
 */
export function wholeShow<R extends PodcastRow>(
  rows: readonly R[],
  channel: string,
  part: string,
  known: Show<R> | null,
  people: People = NOBODY
): Show<R> | null {
  const key = showKeyOf(channel, part);
  let found: Show<R> | null | undefined;
  if (part) {
    const all = rows.flatMap((row) => read(row) ?? []);
    const everybody = atOnce(peopleIn([all], people));
    let name: string | null = null;
    const episodes = all.flatMap((x): Episode<R>[] => {
      if (x.piece && !x.filed) return [];
      const t =
        x.t.part === part
          ? x.t
          : x.t.later.includes(part)
            ? splitEpisodeTitle(titleIn(x.row.v), false, part)
            : null;
      if (!t) return [];
      name ??= t.show;
      const guest = guestOf(x, t.guests, channel, true, everybody);
      return [
        kept(
          {
            row: x.row,
            show: key,
            title: t.title,
            number: t.number,
            guest: guest && asWritten(guest.name, people),
            names: part,
            interview: x.interview,
          },
          known?.title ?? name ?? channel
        ),
      ];
    });
    found = episodes.length
      ? {
          key,
          channel: rows[0].v.name,
          part,
          title: known?.title ?? name ?? channel,
          named: true,
          episodes,
        }
      : null;
  } else
    found = readPodcasts(
      rows,
      new Set([channel.toLowerCase()]),
      undefined,
      people
    ).shows.find((s) => s.key === key);
  if (!known || !found) return found ?? known;
  // (What the list says of one counts: it knows more of the channel's shows.)
  const here = new Map(
    [...found.episodes, ...known.episodes].map((e) => [e.row.v.metadataId, e])
  );
  return {
    ...found,
    title: known.title,
    named: known.named,
    episodes: [...here.values()].sort(byDate),
  };
}
