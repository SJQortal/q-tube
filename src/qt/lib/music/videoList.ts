// The list a music video was opened from: the others of it play after it. Each video that was open
// keeps its list, so that Back and a reload bring it back (sessionStorage).
import { create } from 'zustand';
import type { Phrase } from '../i18n.ts';
import type { MusicVideo } from './types.ts';
import { inPlaceOf, mixed, videoKeyOf } from './videoQueue.ts';

export interface VideoList {
  /** Another list has another number. */
  id: number;
  /** What the queue calls it: kept, so not in the language of now. */
  title: Phrase;
  /** Its page. */
  to: string | null;
  /** The videos (videoKeyOf), in the order they play in. */
  keys: readonly string[];
  /** Their own order, while they are mixed. */
  ordered: readonly string[] | null;
}

export const useVideoList = create<VideoList>(() => ({
  id: 0,
  title: '',
  to: null,
  keys: [],
  ordered: null,
}));

let lastId = 0;
/** One of these videos is opened, or was found to be like the one that is open. */
export function listVideos(
  title: Phrase,
  to: string | null,
  videos: readonly MusicVideo[]
): void {
  // (Also after a reload: later than any before it.)
  lastId = Math.max(lastId + 1, Date.now());
  useVideoList.setState({
    id: lastId,
    title,
    to,
    keys: videos.map(({ v }) => videoKeyOf(v)),
    ordered: null,
  });
}

/** Mixes them, `here` first, or puts them back in their order. */
export function mixVideos(on: boolean, here: string): void {
  const { keys, ordered } = useVideoList.getState();
  if (on)
    useVideoList.setState({
      keys: mixed(keys, here),
      ordered: ordered ?? keys,
    });
  else if (ordered) useVideoList.setState({ keys: ordered, ordered: null });
}

/** `from` is shown at the address of `to` now: that one goes on from its place in the list. */
export function movedInList(from: string, to: string): void {
  const { keys, ordered } = useVideoList.getState();
  if (!keys.includes(from)) return;
  useVideoList.setState({
    keys: inPlaceOf(keys, from, to),
    ordered: ordered && inPlaceOf(ordered, from, to),
  });
}

// ---------------------------------------------------------------- kept for Back and a reload
const KEPT = 'qt.video-lists';
/** So many lists, and so many videos that were opened from them. */
const LISTS = 8;
const OPENED = 60;

interface Kept {
  lists: VideoList[];
  /** The videos that were open (videoKeyOf), each with the number of its list; the last one last. */
  opened: [string, number][];
}
const isList = (x: VideoList | null): x is VideoList =>
  Number.isFinite(x?.id) &&
  x?.title != null &&
  Array.isArray(x.keys) &&
  (x.ordered === null || Array.isArray(x.ordered));

function readKept(): Kept {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEPT) ?? '') as Kept;
    if (Array.isArray(x.lists) && Array.isArray(x.opened))
      return { lists: x.lists.filter(isList), opened: x.opened };
  } catch {
    /* Nothing kept, or no storage here. */
  }
  return { lists: [], opened: [] };
}

/** `here` is open, from the list there is now. */
export function keepList(here: string): void {
  const { id, title, to, keys, ordered } = useVideoList.getState();
  if (!keys.includes(here)) return;
  const kept = readKept();
  const lists = [
    ...kept.lists.filter((l) => l.id !== id),
    { id, title, to, keys, ordered },
  ].slice(-LISTS);
  const opened = [
    ...kept.opened.filter(([key]) => key !== here),
    [here, id] as [string, number],
  ]
    .filter(([, n]) => lists.some((l) => l.id === n))
    .slice(-OPENED);
  try {
    sessionStorage.setItem(KEPT, JSON.stringify({ lists, opened }));
  } catch {
    /* Full, or none here: Back shows what is like the video. */
  }
}

/** `here` is opened anew, and not from a list: the one it had is over. */
export function forgetList(here: string): void {
  listVideos('', null, []);
  const kept = readKept();
  const opened = kept.opened.filter(([key]) => key !== here);
  if (opened.length === kept.opened.length) return;
  try {
    sessionStorage.setItem(
      KEPT,
      JSON.stringify({ ...kept, opened } satisfies Kept)
    );
  } catch {
    /* None here: nothing was kept. */
  }
}

/**
 * `here` opens. After a Back it has the list it had before; so it has when no list has it now (a
 * reload, a link).
 */
export function listFor(here: string, back: boolean): void {
  const now = useVideoList.getState();
  if (!back && now.keys.includes(here)) return;
  const kept = readKept();
  const id = kept.opened.find(([key]) => key === here)?.[1];
  const list = kept.lists.find((l) => l.id === id);
  if (!list || list.id === now.id || !list.keys.includes(here)) return;
  useVideoList.setState(list);
}
