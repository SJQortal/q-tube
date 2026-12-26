// The podcasts in their order: what they are about, found by words, and the rows of the first page.
// Pure, so it can be tested on its own.
import { genreName, inGenre, PODCAST_TOPICS, type Filed } from '../genres.ts';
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
  topic === 'interviews' ? e.interview : inGenre(e.row.v, topic);
export const topicsOf = (v: Filed): number[] =>
  TOPICS.filter((id) => inGenre(v, id));
export const topicName = (topic: PodcastTopic): string =>
  topic === 'interviews' ? 'Interviews' : genreName(topic);

export interface TopicCount {
  topic: number;
  episodes: number;
}
/** The topics that have some, the ones with the most first. */
export const topicCounts = (episodes: readonly Episode[]): TopicCount[] =>
  TOPICS.map((topic) => ({
    topic,
    episodes: episodes.filter((e) => isAbout(e, topic)).length,
  }))
    .filter((x) => x.episodes > 0)
    .sort((a, b) => b.episodes - a.episodes);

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

/** The part of a long list around one of it: a queue is kept for Back, and thousands are too many for that. */
export function around<T>(
  list: readonly T[],
  at: number,
  most = 400
): readonly T[] {
  if (list.length <= most) return list;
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
    ...topicsOf(e.row.v).map(topicName),
    aboutText(e.row.about),
  ]);
};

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
