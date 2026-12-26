// The list a music video was opened from: the others of it play after it.
import { create } from 'zustand';
import type { MusicVideo } from './types.ts';
import { mixed, videoKeyOf } from './videoQueue.ts';

interface VideoList {
  /** What the queue calls it. */
  title: string;
  /** Its page. */
  to: string | null;
  /** The videos (videoKeyOf), in the order they play in. */
  keys: readonly string[];
  /** Their own order, while they are mixed. */
  ordered: readonly string[] | null;
}

export const useVideoList = create<VideoList>(() => ({
  title: '',
  to: null,
  keys: [],
  ordered: null,
}));

/** One of these videos is opened, or was found to be like the one that is open. */
export const listVideos = (
  title: string,
  to: string | null,
  videos: readonly MusicVideo[]
): void =>
  useVideoList.setState({
    title,
    to,
    keys: videos.map(({ v }) => videoKeyOf(v)),
    ordered: null,
  });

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
