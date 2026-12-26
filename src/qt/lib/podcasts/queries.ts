// Podcasts for their pages: hooks over what the node lists, without hidden channels and the videos
// that were deleted.
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useKeep } from '../gone';
import { useHiddenKeys } from '../hidden';
import { isHiddenName } from '../hiddenNames.ts';
import { videoKeyOf } from '../music/videoQueue.ts';
import {
  podcastVideos,
  videosOfChannel,
  type VideoWithAbout,
} from '../service';
import {
  readPodcasts,
  readSome,
  showKeyOf,
  wholeShow,
  type Episode,
  type Podcasts,
  type Show,
} from './episodes.ts';
import { isAbout, listedShows, topicCounts, variedOf } from './library.ts';
import type { PodcastTopic } from './paths.ts';
import { shortName } from './title.ts';

export type PodcastEpisode = Episode<VideoWithAbout>;
export type PodcastShow = Show<VideoWithAbout>;
export interface PodcastLibrary extends Podcasts<VideoWithAbout> {
  /** By their key. */
  showOf: ReadonlyMap<string, PodcastShow>;
  /** By their videoKeyOf. */
  episodeOf: ReadonlyMap<string, PodcastEpisode>;
}

const NONE: readonly VideoWithAbout[] = [];

/** The rows of the last time: a video that did not change stays the same object, and is not read again. */
let before = new Map<string, VideoWithAbout>();
async function listedPodcasts(): Promise<VideoWithAbout[]> {
  const rows = (await podcastVideos()).map((row) => {
    const old = before.get(videoKeyOf(row.v));
    return old &&
      old.v.created === row.v.created &&
      old.v.size === row.v.size &&
      old.v.title === row.v.title &&
      old.about === row.about
      ? old
      : row;
  });
  before = new Map(rows.map((row) => [videoKeyOf(row.v), row]));
  // A little at a time: the page stays quick while thousands of titles are read.
  for (let i = 0; i < rows.length;) {
    i = readSome(rows, i, 8);
    await new Promise((r) => setTimeout(r));
  }
  return rows;
}

/** What was made of a list the last time, for all that show it. */
function once<From extends object, Made>(make: (from: From) => Made) {
  const made = new WeakMap<From, Made>();
  return (from: From): Made => {
    let x = made.get(from);
    if (x === undefined) made.set(from, (x = make(from)));
    return x;
  };
}

const shown = new WeakMap<object, readonly VideoWithAbout[]>();
/** The rows without those that are not to be shown: the same list until one more goes or comes back. */
function useShown(
  rows: readonly VideoWithAbout[] | undefined
): readonly VideoWithAbout[] {
  const hidden = useHiddenKeys();
  const keep = useKeep();
  return useMemo(() => {
    if (!rows) return NONE;
    const now = rows.filter(
      ({ v }) => !isHiddenName(hidden, v.name) && keep(v.name, v.metadataId)
    );
    const old = shown.get(rows);
    if (old?.length === now.length && old.every((row, i) => row === now[i]))
      return old;
    shown.set(rows, now);
    return now;
  }, [rows, hidden, keep]);
}

const libraryOf = once((rows: readonly VideoWithAbout[]): PodcastLibrary => {
  const { episodes, shows, people } = readPodcasts(rows);
  return {
    episodes,
    shows,
    people,
    showOf: new Map(shows.map((s) => [s.key, s])),
    episodeOf: new Map(episodes.map((e) => [videoKeyOf(e.row.v), e])),
  };
});
/** The podcasts of a channel, by all of its videos. */
const channelOf = once((rows: readonly VideoWithAbout[]) =>
  readPodcasts(rows, new Set([rows[0]?.v.name.toLowerCase()]))
);
interface Whole {
  key?: string;
  known?: PodcastShow | null;
  show?: PodcastShow | null;
}
const wholes = once<readonly VideoWithAbout[], Whole>(() => ({}));
function wholeOf(
  rows: readonly VideoWithAbout[],
  channel: string,
  part: string,
  known: PodcastShow | null,
  people: PodcastLibrary['people']
): PodcastShow | null {
  if (!rows.length) return known;
  const last = wholes(rows);
  const key = showKeyOf(channel, part);
  if (last.key !== key || last.known !== known)
    Object.assign(last, {
      key,
      known,
      show: wholeShow(rows, channel, part, known, people),
    });
  return last.show!;
}

/** The shows for a list. */
export const showsIn = once((lib: PodcastLibrary) => listedShows(lib.shows));
const byTopic = once<
  PodcastLibrary,
  Map<PodcastTopic, readonly PodcastEpisode[]>
>(() => new Map());
export function episodesAbout(
  lib: PodcastLibrary,
  topic: PodcastTopic
): readonly PodcastEpisode[] {
  const lists = byTopic(lib);
  let list = lists.get(topic);
  if (!list)
    lists.set(topic, (list = lib.episodes.filter((e) => isAbout(e, topic))));
  return list;
}
/** The interviews and the topics that have some, with how many. */
export const topicsIn = once((lib: PodcastLibrary) => {
  const interviews = episodesAbout(lib, 'interviews').length;
  return [
    ...(interviews
      ? [{ topic: 'interviews' as const, episodes: interviews }]
      : []),
    ...topicCounts(lib.episodes),
  ];
});

/** So many cards in a row; its page has them all. */
export const IN_ROW = 16;
/** A topic with fewer has no row of its own. */
const TOPIC_HAS = 6;
const TOPIC_ROWS = 8;
/** The rows of the first page. */
export const homeRows = once((lib: PodcastLibrary) => ({
  newest: variedOf(lib.episodes, IN_ROW + 1),
  interviews: variedOf(episodesAbout(lib, 'interviews'), IN_ROW, 2),
  topics: topicCounts(lib.episodes)
    .filter((t) => t.episodes >= TOPIC_HAS)
    .slice(0, TOPIC_ROWS)
    .map(({ topic }) => ({
      topic,
      episodes: variedOf(episodesAbout(lib, topic), IN_ROW, 3),
    })),
}));

const FRESH = { staleTime: 2 * 60_000, gcTime: 30 * 60_000 };

/** All podcasts and interviews that are known, and their shows. The same object until something in it changes. */
export function usePodcasts() {
  const q = useQuery({
    queryKey: ['podcasts'],
    queryFn: listedPodcasts,
    structuralSharing: false,
    ...FRESH,
  });
  const rows = useShown(q.data);
  const lib = libraryOf(rows);
  return {
    lib,
    loading: q.isLoading,
    error: rows.length ? null : q.error,
    refetch: q.refetch,
  };
}

/** A channel's videos, whole or those with a show's name in their titles; null: not yet. */
function useChannelRows(
  channel: string,
  title: string | undefined,
  on: boolean
) {
  const q = useQuery({
    queryKey: ['podcast-show', channel.toLowerCase(), title ?? ''],
    queryFn: () => videosOfChannel(channel, title),
    enabled: on,
    structuralSharing: false,
    ...FRESH,
  });
  return { ...q, rows: useShown(q.data) };
}

/** A show with all of its episodes: the ones that are known at once, the rest a moment later. */
export function useShow(channel: string, part: string, on = true) {
  const { lib, loading } = usePodcasts();
  const known = lib.showOf.get(showKeyOf(channel, part)) ?? null;
  const q = useChannelRows(
    channel,
    part ? shortName(known?.title ?? part) : undefined,
    on && !loading
  );
  const { rows } = q;
  const show = wholeOf(rows, channel, part, known, lib.people);
  return {
    show,
    /** Nothing to show yet. */
    loading: !show && (loading || q.isLoading),
    /** All of its episodes are there. */
    complete: q.data !== undefined,
    error: show ? null : q.error,
    refetch: q.refetch,
  };
}

/** An episode and its show. One that is too old for the list of podcasts is looked for among its channel's videos. */
export function useEpisode(name: string, metadataId: string) {
  const { lib, loading } = usePodcasts();
  const key = videoKeyOf({ name, metadataId });
  const known = lib.episodeOf.get(key) ?? null;
  const { rows, isLoading } = useChannelRows(
    name,
    undefined,
    !loading && !known
  );
  const found = known || !rows.length ? null : channelOf(rows);
  const episode =
    known ?? found?.episodes.find((e) => videoKeyOf(e.row.v) === key) ?? null;
  return {
    episode,
    show:
      (known
        ? lib.showOf.get(known.show)
        : found?.shows.find((s) => s.key === episode?.show)) ?? null,
    /** Not known yet whether it is one. */
    loading: !episode && (loading || isLoading),
  };
}
