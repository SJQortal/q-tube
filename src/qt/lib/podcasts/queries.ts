// Podcasts for their pages: hooks over what the node lists, without hidden channels and the videos
// that were deleted. The first page needs only the newest; the older ones come behind it.
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isGone, useGoneStore } from '../gone';
import { hiddenNamesNow, useHiddenNames } from '../hidden';
import { hiddenKeys, isHiddenName } from '../hiddenNames.ts';
import { ownNode } from '../missingDetails';
import { videoKeyOf } from '../music/videoQueue.ts';
import { queryClient, untilListed } from '../queries';
import { useIsShown } from '../router';
import {
  askSubwire,
  podcastPage,
  subwireEpisode,
  subwireFile,
  videosOfChannel,
  type VideoWithAbout,
} from '../service';
import { isSubwireEpisode } from '../sources/subwire.ts';
import type { VideoCard } from '../types';
import {
  readingPodcasts,
  readPodcasts,
  readSome,
  showKeyOf,
  wholeShow,
  type Episode,
  type Podcasts,
  type Show,
} from './episodes.ts';
import {
  heldOrder,
  heldRow,
  isAbout,
  listedShows,
  readTexts,
  topicCounts,
  topicsOf,
  variedOf,
} from './library.ts';
import type { PodcastTopic } from './paths.ts';
import { shortName } from './title.ts';
import { podcastRows, withJoined, type KnownRows } from './rows.ts';
import { subwireItems } from './subwire.ts';

export type PodcastEpisode = Episode<VideoWithAbout>;
export type PodcastShow = Show<VideoWithAbout>;
export interface PodcastLibrary extends Podcasts<VideoWithAbout> {
  /** By their key. */
  showOf: ReadonlyMap<string, PodcastShow>;
  /** By their videoKeyOf. */
  episodeOf: ReadonlyMap<string, PodcastEpisode>;
}

const NONE: readonly VideoWithAbout[] = [];

/** What was made of a list the last time, for all that show it. */
function once<From extends object, Made>(make: (from: From) => Made) {
  const made = new WeakMap<From, Made>();
  return (from: From): Made => {
    let x = made.get(from);
    if (x === undefined) made.set(from, (x = make(from)));
    return x;
  };
}

interface ShownRows {
  /** The hidden channels and how many were found deleted, when it was made. */
  by: string;
  list: readonly VideoWithAbout[];
}
const shownRows = new WeakMap<object, ShownRows>();
/** The rows without those that are not to be shown: the same list until one more goes or comes back. */
function shownOf(
  rows: readonly VideoWithAbout[],
  names: readonly string[],
  gone: number
): readonly VideoWithAbout[] {
  const by = `${gone} ${names.join('\n')}`;
  const old = shownRows.get(rows);
  if (old?.by === by) return old.list;
  const hidden = hiddenKeys(names);
  const now = rows.filter(
    ({ v }) => !isHiddenName(hidden, v.name) && !isGone(v.name, v.metadataId)
  );
  const same =
    old?.list.length === now.length && old.list.every((x, i) => x === now[i]);
  const list = same ? old.list : now;
  shownRows.set(rows, { by, list });
  return list;
}
function useShown(
  rows: readonly VideoWithAbout[] | undefined
): readonly VideoWithAbout[] {
  const names = useHiddenNames();
  const gone = useGoneStore((s) => s.v);
  return useMemo(
    () => (rows ? shownOf(rows, names, gone) : NONE),
    [rows, names, gone]
  );
}

const libraries = new WeakMap<readonly VideoWithAbout[], PodcastLibrary>();
function libraryOf(
  rows: readonly VideoWithAbout[],
  found?: Podcasts<VideoWithAbout>
): PodcastLibrary {
  let lib = libraries.get(rows);
  if (!lib) {
    const made = found ?? readPodcasts(rows);
    lib = {
      ...made,
      showOf: new Map(made.shows.map((s) => [s.key, s])),
      episodeOf: new Map(made.episodes.map((e) => [videoKeyOf(e.row.v), e])),
    };
    libraries.set(rows, lib);
  }
  return lib;
}

// ---------------------------------------------------------------- what the node was asked for

/** So long at a time (ms): the page stays quick while thousands of titles are read. */
const SLICE = 8;
const pause = () => new Promise((r) => setTimeout(r));
const store = podcastRows(podcastPage);

/** Reads what came in small pieces, before a page shows it: then it is there at once. */
async function prepared(
  known: KnownRows<VideoWithAbout>
): Promise<KnownRows<VideoWithAbout>> {
  const { rows } = known;
  for (let i = 0; i < rows.length;) {
    i = readSome(rows, i, SLICE);
    await pause();
  }
  const list = shownOf(rows, hiddenNamesNow(), useGoneStore.getState().v);
  if (libraries.has(list)) return known;
  const steps = readingPodcasts(list);
  let step = steps.next();
  for (let until = performance.now() + SLICE; !step.done; step = steps.next()) {
    if (performance.now() < until) continue;
    await pause();
    until = performance.now() + SLICE;
  }
  await pause();
  const lib = libraryOf(list, step.value);
  const about = new Map<PodcastTopic, PodcastEpisode[]>();
  const add = (topic: PodcastTopic, e: PodcastEpisode) => {
    const some = about.get(topic);
    if (some) some.push(e);
    else about.set(topic, [e]);
  };
  for (let i = 0; i < lib.episodes.length; i += 400) {
    await pause();
    for (const e of lib.episodes.slice(i, i + 400)) {
      if (e.interview) add('interviews', e);
      for (const topic of topicsOf(e.row.v)) add(topic, e);
    }
  }
  for (const [topic, some] of about) byTopic(lib).set(topic, some);
  await pause();
  topicsIn(lib);
  homeRows(lib);
  return known;
}

let reading: Promise<KnownRows<VideoWithAbout>> | null = null;
/** What is known now, read: once for all that ask at the same time. (More can come while it is being read.) */
const readNow = (): Promise<KnownRows<VideoWithAbout>> =>
  (reading ??= (async () => {
    try {
      let known = store.now();
      while ((await prepared(known)) !== store.now()) known = store.now();
      return known;
    } finally {
      reading = null;
    }
  })());

/** After the page is there; and after a node that did not answer. */
const BEGIN = 1500;
const AGAIN = 15_000;
const TRIES = 3;

const subwire = subwireItems(askSubwire);
/** The first page is being made: what comes from SubWire now joins it when it is there. */
let making = false;
let waiting: readonly VideoWithAbout[] | null = null;
const isMade = () => queryClient.getQueryData(ROWS.queryKey) !== undefined;
function joinSubwire(items: readonly VideoWithAbout[]): void {
  if (making) waiting = items;
  else if (store.join(items) && isMade()) void publish();
}
/**
 * SubWire's episodes: the ones that an earlier visit kept at once, the rest after the `first` rows of
 * the page, which never waits for them.
 */
async function askForSubwire(
  first?: Promise<unknown>,
  tries = TRIES
): Promise<void> {
  const whole = await subwire.refresh(joinSubwire, first).catch(() => false);
  if (whole) return;
  if (tries > 1)
    setTimeout(() => void askForSubwire(undefined, tries - 1), AGAIN);
  else if (!store.now().joined) joinSubwire([]);
}

/** The same for every hook that shows them: 26,000 rows are not to be compared one by one. */
const ROWS = {
  queryKey: ['podcasts'],
  queryFn: async () => {
    const first = store.newest();
    void askForSubwire(first.catch(() => undefined));
    await first;
    making = !isMade();
    try {
      return await readNow();
    } finally {
      if (making)
        setTimeout(() => {
          making = false;
          if (waiting) joinSubwire(waiting);
          waiting = null;
        });
    }
  },
  structuralSharing: false,
  staleTime: 2 * 60_000,
  gcTime: Infinity,
};
/** More rows are known: the pages show them. */
async function publish(): Promise<void> {
  const known = await readNow();
  queryClient.setQueryData(ROWS.queryKey, known, {
    // (The newest are asked for again as if nothing had come.)
    updatedAt: queryClient.getQueryState(ROWS.queryKey)?.dataUpdatedAt,
  });
}

/** When the browser has nothing else to do. */
const idle = () =>
  new Promise<void>((r) => {
    if (typeof requestIdleCallback === 'function')
      requestIdleCallback(() => r(), { timeout: 1000 });
    else setTimeout(r, 50);
  });

/**
 * The older ones, a page after the other, while a page of Podcasts is shown on a node of one's own:
 * from another one they would be ten megabytes over the network. `atOnce`: this page is for all of them.
 */
export function useOlder(atOnce: boolean): void {
  const shown = useIsShown();
  const { data } = useQuery(ROWS);
  const on = ownNode && shown && data !== undefined && !data.whole;
  useEffect(() => {
    if (!on) return;
    let stopped = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    void (async () => {
      if (!atOnce) await wait(BEGIN);
      for (let tries = 0; !stopped && tries < TRIES;) {
        await idle();
        if (stopped) return;
        try {
          await store.older();
          await publish();
          tries = 0;
        } catch {
          tries += 1;
          await wait(AGAIN);
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [on, atOnce]);
  // All are there: the search answers the first letter at once, too.
  const all = shown && data?.whole ? data.rows : null;
  useEffect(() => {
    const list = all && shownRows.get(all)?.list;
    const lib = list && libraries.get(list);
    if (!lib) return;
    let stopped = false;
    void (async () => {
      for (let i = 0; !stopped && i < lib.episodes.length;) {
        await idle();
        i = readTexts(lib, i, SLICE);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [all]);
}

/** So many pages at most for one press. */
const LOOK_BACK = 4;
/** Older ones where they do not come by themselves: until a list with `n` of them has more. */
export function useLookBack(n: number) {
  const now = useRef(n);
  useEffect(() => {
    now.current = n;
  }, [n]);
  const { mutate, isPending, error } = useMutation({
    mutationFn: async () => {
      const before = now.current;
      for (let i = 0; i < LOOK_BACK && now.current === before; i += 1) {
        await store.older();
        await publish();
        if (store.now().whole) return;
        await pause();
      }
    },
  });
  return { lookBack: () => mutate(), looking: isPending, error };
}

/** The words somebody typed are asked for after a moment without another letter. */
const TYPED = 350;
/**
 * The node looks for the words, too, while not all episodes are here: then they are found however
 * old they are.
 */
export function useWithWords(words: string) {
  const { data } = useQuery(ROWS);
  const text = words.trim().toLowerCase();
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setTyped(text), TYPED);
    return () => window.clearTimeout(t);
  }, [text]);
  const needed = text !== '' && data !== undefined && !data.whole;
  const q = useQuery({
    queryKey: ['podcasts-with', typed],
    queryFn: async () => {
      const found = await store.withWords(typed);
      await publish();
      return { whole: found };
    },
    enabled: needed && typed !== '' && typed === text,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  });
  const is = typed === text;
  return {
    /** The node is still looking for them. */
    asking: needed && !(is && (q.data || q.error)),
    /** Everything that has them is here. */
    whole: !needed || (!ownNode && is && q.data?.whole === true),
    error: needed && is ? q.error : null,
    refetch: q.refetch,
  };
}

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
  topics: topicsIn(lib)
    .flatMap(({ topic, episodes }) =>
      topic !== 'interviews' && episodes >= TOPIC_HAS ? topic : []
    )
    .slice(0, TOPIC_ROWS)
    .map((topic) => ({
      topic,
      episodes: variedOf(episodesAbout(lib, topic), IN_ROW, 3),
    })),
}));

type HomeRows = ReturnType<typeof homeRows>;
/** The rows as they stand, with the episodes as they are now. */
function rowsNow(rows: HomeRows, lib: PodcastLibrary): HomeRows {
  const next = homeRows(lib);
  const find = (e: PodcastEpisode) => lib.episodeOf.get(videoKeyOf(e.row.v));
  const topics = new Map(next.topics.map((t) => [t.topic, t.episodes]));
  return {
    newest: heldRow(rows.newest, next.newest, find),
    interviews: heldRow(rows.interviews, next.interviews, find),
    topics: rows.topics.map(({ topic, episodes }) => ({
      topic,
      episodes: heldRow(episodes, topics.get(topic) ?? [], find),
    })),
  };
}
/**
 * The rows of the first page. Older episodes that come while it is open change the counts, not what
 * stands in the rows; they are there the next time.
 */
export function useHomeRows(lib: PodcastLibrary, fresh: number): HomeRows {
  const [held, setHeld] = useState(() => ({ lib, fresh, rows: homeRows(lib) }));
  if (held.lib === lib) return held.rows;
  const rows =
    held.fresh === fresh && held.rows.newest.length
      ? rowsNow(held.rows, lib)
      : homeRows(lib);
  setHeld({ lib, fresh, rows });
  return rows;
}

const FRESH = { staleTime: 2 * 60_000, gcTime: 30 * 60_000 };

/** All podcasts and interviews that are known, and their shows. The same object until something in it changes. */
export function usePodcasts() {
  const q = useQuery(ROWS);
  const rows = useShown(q.data?.rows);
  const lib = libraryOf(rows);
  return {
    lib,
    loading: q.isLoading,
    /** These are all; otherwise there are older ones. */
    whole: q.data?.whole ?? false,
    /** SubWire's episodes are among them. */
    joined: Boolean(q.data?.joined),
    /** Another number when newer ones came. */
    fresh: q.data?.fresh ?? 0,
    error: rows.length ? null : q.error,
    refetch: q.refetch,
  };
}

/** A list whose first `shown` stay in their place while older ones come to it; `fresh`: usePodcasts', null: they need not. */
export function useHeld<T>(
  list: readonly T[],
  keyOf: (x: T) => string,
  shown: number,
  fresh: number | null
): readonly T[] {
  const [held, setHeld] = useState({ of: list, list, fresh });
  if (held.of === list) return held.list;
  const now =
    fresh !== null && held.fresh === fresh
      ? heldOrder(held.list, list, keyOf, shown)
      : list;
  setHeld({ of: list, list: now, fresh });
  return now;
}

const withSubwire = new WeakMap<
  readonly VideoWithAbout[],
  {
    joined: KnownRows<VideoWithAbout>['joined'];
    list: readonly VideoWithAbout[];
  }
>();
/** A channel's videos with its episodes of SubWire among them. `title`: only those that have it in their titles. */
function channelWith(
  rows: readonly VideoWithAbout[],
  joined: KnownRows<VideoWithAbout>['joined'],
  channel: string,
  title = ''
): readonly VideoWithAbout[] {
  if (!joined?.size) return rows;
  let x = withSubwire.get(rows);
  if (x?.joined !== joined) {
    const [name, words] = [channel.toLowerCase(), title.toLowerCase()];
    const list = withJoined(
      rows,
      joined,
      ({ v }) =>
        v.name.toLowerCase() === name && v.title.toLowerCase().includes(words)
    );
    const was = x?.list ?? rows;
    const same =
      was.length === list.length && list.every((row, i) => row === was[i]);
    withSubwire.set(rows, (x = { joined, list: same ? was : list }));
  }
  return x.list;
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
  const joined = useQuery(ROWS).data?.joined ?? null;
  const rows = q.data && channelWith(q.data, joined, channel, title);
  return { ...q, rows: useShown(rows) };
}

/** How the title of a show was asked for the first time: found again, it may be written differently. */
const askedAs = new Map<string, string>();
function titleOf(key: string, title: string): string {
  let short = askedAs.get(key);
  if (short === undefined) askedAs.set(key, (short = shortName(title)));
  return short;
}

/** A show with all of its episodes: the ones that are known at once, the rest a moment later. */
export function useShow(channel: string, part: string, on = true) {
  const { lib, loading } = usePodcasts();
  const key = showKeyOf(channel, part);
  const known = lib.showOf.get(key) ?? null;
  const asks = on && !loading;
  const q = useChannelRows(
    channel,
    part && asks ? titleOf(key, known?.title ?? part) : undefined,
    asks
  );
  const { rows } = q;
  const show = wholeOf(rows, channel, part, known, lib.people);
  return {
    show,
    /** Nothing to show yet. */
    loading: !show && (loading || q.isLoading),
    /** All of its episodes are there. */
    complete: q.data !== undefined,
    /** They did not come; the ones that are known are there. */
    error: q.error,
    refetch: q.refetch,
  };
}

/** An episode and its show. One that is too old for the list of podcasts is looked for among its channel's videos. */
export function useEpisode(name: string, metadataId: string) {
  const { lib, loading, joined } = usePodcasts();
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
    loading:
      !episode &&
      (loading || isLoading || (!joined && isSubwireEpisode(metadataId))),
  };
}

/** What SubWire has of a video that is an episode there, too: its show notes and its cover. */
export function useSubwireNotes(v: VideoCard | undefined) {
  const { name = '', sourceId = '', metadataId } = v ?? {};
  return useQuery({
    queryKey: ['subwire', name, sourceId],
    queryFn: async () => {
      const e = await subwireEpisode(name, sourceId);
      const said = e && subwireFile(e);
      // (Now it is certain which video it is.)
      if (said)
        subwire.learn({ name, identifier: sourceId }, said, joinSubwire);
      return e;
    },
    enabled: sourceId !== '' && sourceId !== metadataId,
    // The node may still have to fetch it.
    refetchInterval: untilListed,
    ...FRESH,
    staleTime: Infinity,
  });
}
