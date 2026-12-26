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
import { splitEpisodeTitle, type EpisodeTitle } from './title.ts';

/** What is read of a video. */
export interface PodcastRow {
  v: Filed & {
    name: string;
    title: string;
    metadataId: string;
    created: number;
  };
  /** The beginning of its description. */
  about: string;
}

export interface Episode<R extends PodcastRow = PodcastRow> {
  row: R;
  /** Its show's: showKeyOf. */
  show: string;
  /** Without the show's name and the number. */
  title: string;
  number: string | null;
  guest: string | null;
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
  /\bpodcast\b|\b(?:in this|this is an?|we present an|pleased to present an|an exclusive|today['’]?s) (?:\p{L}+ )?interview\b|\b(?:i|we) (?:interview|sit down with|speak with|talk with|am joined by|are joined by)\b|\bjoins (?:me|us)\b|\bjoins [\p{L}. ]{3,40} (?:to (?:discuss|talk|explain|break|explore|unpack|describe|share|reveal)|for an?)\b|\b(?:my|our|special|today['’]?s) guests?\b|\bs[ia]ts? down with\b|\bin this conversation\b/u;
const EPISODE_ABOUT =
  /\bin (?:this|today['’]?s|the latest)[^.!?\n]{0,40}\bepisode\b|\bfull episode\b|\bthank you for listening\b|\bfull show notes\b/;
/** Trailers and short pieces of one, and what is said about one. */
const PIECE =
  /\bclip (?:is )?from\b|\b(?:official )?(?:trailer|teaser|preview)\b|\bshorts?\b\s*$|#shorts?\b/;
const PODCAST_TOLD =
  /\bpodcast(?:s|ers?)? (?:is|was|gets?|hosts?|bros?|clip|network|app|studio|equipment|setup)\b/;

const filedAs = (v: Filed): 'podcast' | 'interview' | 'never' | null => {
  const ids = genresOf(v);
  if (ids.includes(PODCAST)) return 'podcast';
  if (ids.includes(INTERVIEW)) return 'interview';
  return ids.some((id) => NEVER.has(id)) || NEVER.has(v.category ?? 0)
    ? 'never'
    : null;
};

interface Read<R extends PodcastRow> {
  row: R;
  t: EpisodeTitle;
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
  const title = row.v.title.toLowerCase();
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
  return {
    row,
    t: splitEpisodeTitle(row.v.title),
    filed,
    sure:
      interview || podcast || (talk && episode) ? 2 : talk || episode ? 1 : 0,
    interview: interview || filed === 'interview',
    piece,
  };
}

// ---------------------------------------------------------------- shows

/** So many different numbers, or guests, make a show of what stands before them. */
const NUMBERS = 3;
const GUESTS = 5;
/** A channel whose descriptions say so often that people talk: then they do in each of those. */
const OFTEN = 5;
/** A documentary has a few numbered parts; a show goes on. */
const NUMBER_REACHED = 20;
/** A show talks with guests when so many of its titles name one. */
const WITH_GUESTS = 0.35;
/** A channel is a podcast when so many of its videos say that they are, or that people talk in them. */
const CHANNEL_TALKS = 0.4;
/** The same for one that calls itself a show. */
const SHOW_TALKS = 0.2;
/** The show a channel is, when so many of its episodes are of it. */
const CHANNEL_SHOW = 0.75;

/** What numbers stand after without being a show's name. */
const NO_SHOW =
  /^(?:live|livestream|stream|part|day|week|season|s\d+|chapter|lesson|vlog|video|update|episode|ep|special|qa|q a|ama|meditation|guided meditation|.*\bguided meditation|part \d.*)$/;

/** One show, however it is written. */
export const partKeyOf = (name: string): string =>
  folded(name).replace(/^the (?=.)/, '');
export const showKeyOf = (channel: string, part: string): string =>
  `${channel.toLowerCase()}/${part}`;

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

function channelsEpisodes<R extends PodcastRow>(
  channel: string,
  list: readonly Read<R>[],
  talks: boolean,
  why?: Map<R, string>
): Read<R>[] {
  const parts = new Map<string, Read<R>[]>();
  for (const x of list) {
    const k = x.t.show ? partKeyOf(x.t.show) : '';
    const some = parts.get(k);
    if (some) some.push(x);
    else parts.set(k, [x]);
  }
  const often = list.filter((x) => x.sure > 0 && !x.piece).length >= OFTEN;
  return [...parts].flatMap(([part, some]) => {
    const named = NO_SHOW.test(part) ? '' : part;
    const numbers = new Set(some.flatMap((x) => x.t.number ?? []));
    const highest = Math.max(0, ...[...numbers].map((n) => parseInt(n, 10)));
    const guests = new Set(
      some.flatMap((x) => (x.t.guest ? folded(x.t.guest) : []))
    );
    const sure = some.filter((x) => x.sure === 2).length;
    const numbered =
      numbers.size >= NUMBERS &&
      (highest >= NUMBER_REACHED || (named !== '' && sure > 0));
    const guested =
      named !== '' &&
      guests.size >= GUESTS &&
      some.filter((x) => x.t.named).length / some.length >= WITH_GUESTS;
    const told = named !== '' && sure >= NUMBERS && sure / some.length >= 0.5;
    return some.flatMap((x) => {
      // The guest's name is in the description too, where people talk.
      const met = () =>
        x.sure === 1 &&
        x.t.guest !== null &&
        folded(x.row.about).includes(folded(x.t.guest).split(' ').at(-1)!);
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
      return guested && x.t.guest ? { ...x, interview: true } : x;
    });
  });
}

/** An episode with its whole title: the node lists only the beginning of a long one. */
export function withTitle<R extends PodcastRow>(
  e: Episode<R>,
  title: string | null | undefined
): Episode<R> {
  if (!title || title === e.row.v.title) return e;
  const t = splitEpisodeTitle(title, true);
  // What stands before its first bar is no show's name.
  const whole = t.show !== null && e.title === e.row.v.title;
  return {
    ...e,
    title: whole ? title : t.title,
    number: whole ? e.number : (t.number ?? e.number),
    guest: notHost(t.guest, e.row.v.name) ?? e.guest,
  };
}

const byDate = <R extends PodcastRow>(a: Episode<R>, b: Episode<R>): number =>
  b.row.v.created - a.row.v.created;

/** The shows of a channel's episodes: the one the channel is, or each that has some. */
function channelsShows<R extends PodcastRow>(
  channel: string,
  list: readonly Read<R>[],
  talks: boolean
): Show<R>[] {
  const times = new Map<string, number>();
  for (const { t } of list)
    if (t.show)
      times.set(partKeyOf(t.show), (times.get(partKeyOf(t.show)) ?? 0) + 1);
  /** The show's name in a title, when others have it too, or it says what it is. */
  const nameOf = ({ t }: Read<R>) =>
    t.show &&
    !NO_SHOW.test(partKeyOf(t.show)) &&
    (times.get(partKeyOf(t.show))! >= NAMED || /podcast/i.test(t.show))
      ? t.show
      : null;
  const names = list.flatMap((x) => nameOf(x) ?? []);
  const main = most(names.map(partKeyOf));
  const own = names.filter((n) => hasNameOf(n, channel));
  const isOne =
    talks ||
    names.filter((n) => partKeyOf(n) === main || hasNameOf(n, channel))
      .length >=
      names.length * CHANNEL_SHOW;
  const made = new Map<string, Show<R>>();
  for (const x of list) {
    const name = nameOf(x);
    const part = isOne || !name ? '' : partKeyOf(name);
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
    const guest = notHost(x.t.guest, channel);
    const whole = x.t.show !== null && !name;
    show.episodes.push({
      row: x.row,
      show: show.key,
      // What stands before a bar stays, unless it is the show's name.
      title: whole ? x.row.v.title : x.t.title,
      number: whole ? null : x.t.number,
      guest,
      interview: x.interview,
    });
  }
  for (const show of made.values()) {
    const of = show.part
      ? names.filter((n) => partKeyOf(n) === show.part)
      : !isOne
        ? []
        : own.length >= NAMED
          ? own
          : // Letters only ("ABC #12") say less than the channel's name.
            names.filter((n) => partKeyOf(n) === main && /\s|.{8}/.test(n));
    const title = most(of);
    const times = of.filter((n) => n === title).length;
    show.title =
      title && (show.part || times >= Math.max(of.length, list.length / 2) / 2)
        ? title
        : show.channel;
  }
  return [...made.values()];
}

/**
 * The podcasts and interviews among these videos (given the newest first). `whole`: the channels
 * (small letters) all of whose videos are here, so that they can be judged by them.
 */
export function readPodcasts<R extends PodcastRow>(
  rows: readonly R[],
  whole: ReadonlySet<string> = new Set(),
  why?: Map<R, string>
): Podcasts<R> {
  const channels = new Map<string, Read<R>[]>();
  for (const row of rows) {
    const x = read(row);
    if (!x) continue;
    const key = row.v.name.toLowerCase();
    const list = channels.get(key);
    if (list) list.push(x);
    else channels.set(key, [x]);
  }
  const shows = [...channels].flatMap(([channel, list]) => {
    const talks =
      says(channel) || (whole.has(channel) && talksIn(channel, list));
    const found = channelsEpisodes(channel, list, talks, why);
    return found.length ? channelsShows(channel, found, talks) : [];
  });
  for (const s of shows) s.episodes.sort(byDate);
  return {
    episodes: shows.flatMap((s) => s.episodes).sort(byDate),
    shows: shows.sort((a, b) => byDate(a.episodes[0], b.episodes[0])),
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
  known: Show<R> | null
): Show<R> | null {
  const key = showKeyOf(channel, part);
  let found: Show<R> | null | undefined;
  if (part) {
    const episodes = rows.flatMap((row): Episode<R>[] => {
      const x = read(row);
      if (!x || x.piece || !x.t.show || partKeyOf(x.t.show) !== part) return [];
      const { title, number } = x.t;
      const guest = notHost(x.t.guest, channel);
      return [{ row, show: key, title, number, guest, interview: x.interview }];
    });
    found = episodes.length
      ? {
          key,
          channel: rows[0].v.name,
          part,
          title:
            known?.title ?? splitEpisodeTitle(episodes[0].row.v.title).show!,
          named: true,
          episodes,
        }
      : null;
  } else
    found = readPodcasts(rows, new Set([channel.toLowerCase()])).shows.find(
      (s) => s.key === key
    );
  if (!known || !found) return found ?? known;
  const here = new Map(
    [...known.episodes, ...found.episodes].map((e) => [e.row.v.metadataId, e])
  );
  return {
    ...found,
    title: known.title,
    named: known.named,
    episodes: [...here.values()].sort(byDate),
  };
}
