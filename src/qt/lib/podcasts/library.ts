// The podcasts in their order: what they are about, found by words, and the rows of the first page.
// Pure, so it can be tested on its own.
import {
  genreName,
  genreNameEn,
  genrePhrase,
  inGenre,
  PODCAST_TOPICS,
  type Filed,
} from '../genres.ts';
import { phrase, t, tc, tn, tp, type Phrase } from '../i18n.ts';
import { foundIn } from '../music/library.ts';
import { afterThis, videoKeyOf } from '../music/videoQueue.ts';
import {
  partKeyOf,
  type Episode,
  type PodcastRow,
  type Podcasts,
  type Show,
} from './episodes.ts';
import type { PodcastTopic } from './paths.ts';
import { guestKeyOf, guestsOf } from './title.ts';

/** Two topics that were one category: podcasts from before do not say which of them they are. */
const TOGETHER: Readonly<Record<number, number>> = {
  901: 9,
  902: 9,
  2001: 20,
  2002: 20,
};
/** What podcasts are about, in the order of PODCAST_TOPICS. */
export const TOPICS: readonly number[] = [
  ...new Set(PODCAST_TOPICS.map((id) => TOGETHER[id] ?? id)),
];

export const isAbout = (e: Episode, topic: PodcastTopic): boolean =>
  topic === 'interviews'
    ? e.interview
    : TOPICS.includes(topic)
      ? topicsOf(e.row.v).includes(topic)
      : inGenre(e.row.v, topic);
const topicsRead = new WeakMap<Filed, readonly number[]>();
export function topicsOf(v: Filed): readonly number[] {
  let topics = topicsRead.get(v);
  if (!topics)
    topicsRead.set(v, (topics = TOPICS.filter((id) => inGenre(v, id))));
  return topics;
}
export const topicPhrase = (topic: PodcastTopic): Phrase =>
  topic === 'interviews'
    ? phrase('Interviews')
    : genrePhrase(genreNameEn(topic));
export const topicName = (topic: PodcastTopic): string =>
  tp(topicPhrase(topic));

/**
 * How many there are, where older ones may still be missing (`whole`: none is). On a node of one's
 * own (`comes`) they are on their way; from another one only the newest are asked for. (Only episodes
 * are counted like this: a word put into a sentence cannot be translated.)
 */
export const howMany = (
  n: number,
  _what: 'episode',
  whole: boolean,
  comes: boolean
): string =>
  whole
    ? tn(n, '{n} episode', '{n} episodes ## podcasts')
    : !n
      ? t('No episodes yet')
      : !comes
        ? tn(n, 'The newest {n} episode', 'The newest {n} episodes')
        : n === 1
          ? tc('podcasts', '1+ episodes')
          : tn(n, '{n}+ episode', '{n}+ episodes ## podcasts');

export interface TopicCount {
  topic: number;
  episodes: number;
}
/** The topics that have some, the ones with the most first. */
export function topicCounts(episodes: readonly Episode[]): TopicCount[] {
  const times = new Map<number, number>();
  for (const e of episodes)
    for (const id of topicsOf(e.row.v)) times.set(id, (times.get(id) ?? 0) + 1);
  return TOPICS.flatMap((topic) => {
    const n = times.get(topic);
    return n ? [{ topic, episodes: n }] : [];
  }).sort((a, b) => b.episodes - a.episodes);
}

/**
 * A list to which others came, while somebody looks at it: its first `shown` stay where they are, the
 * new ones are after them. The next time it is opened it is in its order.
 */
export function heldOrder<T>(
  before: readonly T[],
  now: readonly T[],
  keyOf: (x: T) => string,
  shown: number
): readonly T[] {
  const first = before.slice(0, shown).map(keyOf);
  if (first.every((k, i) => i < now.length && keyOf(now[i]) === k)) return now;
  const all = new Map(now.map((x) => [keyOf(x), x]));
  const stay = first.flatMap((k) => all.get(k) ?? []);
  const seen = new Set(first);
  return [...stay, ...now.filter((x) => !seen.has(keyOf(x)))];
}

/**
 * A row that somebody looks at, with what it has now: one that is gone leaves it, and another one comes
 * in at its end. `find`: the same one in the new list.
 */
export function heldRow<T extends object>(
  before: readonly T[],
  now: readonly T[],
  find: (x: T) => T | undefined
): T[] {
  const stay = before.flatMap((x) => find(x) ?? []);
  if (stay.length === before.length) return stay;
  const seen = new Set(stay);
  return [...stay, ...now.filter((x) => !seen.has(x))].slice(0, before.length);
}

/** The first `most` of a list, no more than `each` of one show: a daily show leaves room for others. */
export function variedOf<R extends PodcastRow>(
  episodes: readonly Episode<R>[],
  most: number,
  each = 1
): Episode<R>[] {
  const out: Episode<R>[] = [];
  const of = new Map<string, number>();
  for (const e of episodes) {
    if (out.length >= most) break;
    const n = of.get(e.show) ?? 0;
    if (n >= each) continue;
    of.set(e.show, n + 1);
    out.push(e);
  }
  return out;
}

/** So many of a show among those of your shows. */
const OF_YOURS = 3;
/** The newest episodes of these shows (their keys) that you did not hear (videoKeyOf), at most `most`. */
export const unheardOf = <R extends PodcastRow>(
  episodes: readonly Episode<R>[],
  shows: ReadonlySet<string>,
  heard: ReadonlySet<string>,
  most: number
): Episode<R>[] =>
  shows.size
    ? variedOf(
        episodes.filter(
          (e) => shows.has(e.show) && !heard.has(videoKeyOf(e.row.v))
        ),
        most,
        OF_YOURS
      )
    : [];

/**
 * The part of a long list around the one that is opened: a queue is kept for Back, and thousands are
 * too many for that. (The same episode can be another object, made for its show.)
 */
export function around<E extends Episode>(
  list: readonly E[],
  opened: Episode,
  most = 400
): readonly E[] {
  if (list.length <= most) return list;
  const key = videoKeyOf(opened.row.v);
  const at = list.findIndex((e) => videoKeyOf(e.row.v) === key);
  const from = Math.min(Math.max(0, at - 50), list.length - most);
  return list.slice(from, from + most);
}

/** A list with fewer than this goes on with others. */
const FEW = 10;
/** So many of the show, and so many in all. */
const OF_SHOW = 30;
const GOES_ON = 40;
/**
 * What plays after a short list (`after`: what is left of it): the other episodes of the show, from
 * `here` on and round again, then other shows about the same. `here`: a videoKeyOf.
 */
export function goesOn<R extends PodcastRow>(
  here: string,
  after: readonly Episode<R>[],
  show: Show<R> | null,
  all: readonly Episode<R>[],
  topic: PodcastTopic | null
): Episode<R>[] {
  if (after.length >= FEW) return [];
  const seen = new Set([here, ...after.map((e) => videoKeyOf(e.row.v))]);
  const isNew = (e: Episode<R>) => !seen.has(videoKeyOf(e.row.v));
  const own = show?.episodes ?? [];
  const ofShow = afterThis(
    own,
    own.findIndex((e) => videoKeyOf(e.row.v) === here)
  )
    .filter(isNew)
    .slice(0, OF_SHOW);
  const others = all.filter(
    (e) =>
      e.show !== show?.key && (topic === null || isAbout(e, topic)) && isNew(e)
  );
  return [...ofShow, ...variedOf(others, GOES_ON - ofShow.length, 2)];
}

/** The beginning of a description without its links and marks. */
export const aboutText = (about: string): string =>
  about
    .replace(/https?:\S+|<[^>]*>|&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** The node lists so many bytes of a longer description, less what its categories take. */
const ABOUT_CUT = 130;
/** The same for reading: a description that is cut off somewhere in a word ends after a whole one. */
export function aboutLine(about: string): string {
  const text = aboutText(about);
  return /[.!?…:)"”]$/.test(text) ||
    new TextEncoder().encode(about).length < ABOUT_CUT
    ? text
    : `${text.replace(/[\s,;:–—-]*\s\S*$/, '')}…`;
}

/** What a list says of an episode: the beginning of its description, or its line in the app it comes from. */
export const aboutIn = ({ v, about }: PodcastRow): string =>
  aboutLine(about) || aboutText(v.sourceAbout ?? '');

/**
 * The episodes that have all of the words in their title, show, guest, topic or description, the best first.
 * `shows` has theirs: what is searched in is kept for each episode.
 */
export const searchEpisodes = <R extends PodcastRow>(
  { episodes, shows }: Pick<Podcasts<R>, 'episodes' | 'shows'>,
  words: string
): Episode<R>[] => {
  const titles = new Map(shows.map((s) => [s.key, s.title]));
  return foundIn(episodes, words, (e) => [
    e.title,
    e.guest,
    titles.get(e.show),
    e.row.v.name,
    // As they are shown, and in English.
    ...topicsOf(e.row.v).flatMap((id) => [genreName(id), genreNameEn(id)]),
    aboutText(e.row.about),
    // (One of these two stands in `title`.)
    ...(e.row.v.sourceTitle ? [e.row.v.title, e.row.v.sourceTitle] : []),
    aboutText(e.row.v.sourceAbout ?? ''),
  ]);
};

/** Reads what is searched in for `ms` milliseconds, from one of the episodes on; returns where to go on. */
export function readTexts<R extends PodcastRow>(
  { episodes, shows }: Pick<Podcasts<R>, 'episodes' | 'shows'>,
  from: number,
  ms: number
): number {
  const until = performance.now() + ms;
  let i = from;
  do searchEpisodes({ episodes: episodes.slice(i, (i += 50)), shows }, 'a');
  while (i < episodes.length && performance.now() < until);
  return i;
}

/** The episodes with this guest, however their titles write the name. */
export function episodesWith<R extends PodcastRow>(
  { episodes }: Pick<Podcasts<R>, 'episodes'>,
  guest: string
): Episode<R>[] {
  const key = guestKeyOf(guest);
  return episodes.filter(
    (e) => e.guest && guestsOf(e.guest).some((g) => guestKeyOf(g) === key)
  );
}

/** The shows whose name, or whose channel's, has all of the words. */
export const searchShows = <R extends PodcastRow>(
  shows: readonly Show<R>[],
  words: string
): Show<R>[] => foundIn(shows, words, (s) => [s.title, s.channel]);

/** So many episodes make a show worth a card of its own. */
const SHOW_HAS = 3;
/**
 * The shows for a list, the ones with the newest episode first. One that several channels publish
 * is there once, by the channel that has the most of it.
 */
export function listedShows<R extends PodcastRow>(
  shows: readonly Show<R>[]
): Show<R>[] {
  const best = new Map<string, Show<R>>();
  for (const s of shows) {
    if (!s.named || s.episodes.length < SHOW_HAS) continue;
    const k = partKeyOf(s.title);
    const other = best.get(k);
    if (!other || other.episodes.length < s.episodes.length) best.set(k, s);
  }
  return shows.filter((s) => best.get(partKeyOf(s.title)) === s);
}
/** The same show as other channels publish it. */
export const sameShows = <R extends PodcastRow>(
  shows: readonly Show<R>[],
  here: Pick<Show, 'key' | 'title'>
): Show<R>[] =>
  shows.filter(
    (s) =>
      s.key !== here.key &&
      s.named &&
      partKeyOf(s.title) === partKeyOf(here.title)
  );
