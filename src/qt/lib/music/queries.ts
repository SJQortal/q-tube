// Music for its pages: hooks over the lists (store.ts), as the account and the hidden channels
// have them now.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useHiddenKeys } from '../hidden';
import { isHiddenName } from '../hiddenNames.ts';
import { useFeed } from '../queries';
import { useKept } from './kept';
import { stampOf } from './keys.ts';
import { buildLibrary, EMPTY_LIBRARY, type MusicLibrary } from './library.ts';
import {
  followMusic,
  readAlbum,
  refreshMusic,
  useMusicLists,
  type MusicState,
} from './store';
import { isTalk } from './text.ts';
import type { Album, AlbumTracks, Song } from './types.ts';

type From = [
  MusicState['earbump'],
  MusicState['qmusic'],
  MusicState['qshare'],
  MusicState['read'],
  ReadonlySet<string>,
];
let made: { from: From; lib: MusicLibrary } | null = null;
/** Made once for all that show it. */
function libraryOf(from: From): MusicLibrary {
  if (!made || made.from.some((x, i) => x !== from[i])) {
    const [earbump, qmusic, albums, read, hidden] = from;
    made = {
      from,
      lib:
        earbump.length || qmusic.length || albums.length
          ? buildLibrary({
              songs: [...earbump, ...qmusic],
              albums,
              read,
              hidden,
            })
          : EMPTY_LIBRARY,
    };
  }
  return made.lib;
}

export interface MusicData {
  /** The same object until something in it changes. */
  lib: MusicLibrary;
  /** Nothing to show yet: the first list is on its way. */
  loading: boolean;
  /** Nothing to show, and the node did not give the lists: offer `retry`. */
  failed: boolean;
  /** The list was read whole from the node at least once: what is not in it does not exist. */
  complete: boolean;
  retry: () => void;
}

const retry = () => void refreshMusic();

/** Everything in Music. Loads it, and keeps it fresh while the page is open. */
export function useMusic(): MusicData {
  const { earbump, qmusic, qshare, read, reading, opened, failed, at } =
    useMusicLists();
  const hidden = useHiddenKeys();
  useEffect(followMusic, []);
  const lib = useMemo(
    () => libraryOf([earbump, qmusic, qshare, read, hidden]),
    [earbump, qmusic, qshare, read, hidden]
  );
  const empty = !lib.songs.length && !lib.albums.length;
  const complete = Boolean(at.earbump && at.qmusic && at.qshare);
  return {
    lib,
    loading: empty && !failed.length && (!opened || reading || !complete),
    failed: empty && failed.length > 0 && !reading,
    complete,
    retry,
  };
}

/** A node that has not fetched the album yet is asked again after about 5, 10, 20, 40 and 60 s. */
const untilRead = ({
  state: s,
}: {
  state: { data: unknown; errorUpdateCount: number };
}) =>
  s.data === undefined && s.errorUpdateCount > 0 && s.errorUpdateCount <= 5
    ? Math.min(60_000, 2500 * 2 ** s.errorUpdateCount)
    : false;

/**
 * An album's tracks and cover. On a card with `on` only while it is on screen: the first time the
 * node has to fetch its document. `open`: it is the album's own page, which does not wait for cards.
 * `data.tracks` is empty when nothing in it can be played here.
 */
export function useAlbumTracks(
  album: Album | null | undefined,
  on = true,
  open = false
) {
  const hidden = useHiddenKeys();
  const q = useQuery({
    queryKey: ['music-album', album?.key, album ? stampOf(album) : 0],
    queryFn: () => readAlbum(album!, open ? 'page' : 'background'),
    enabled: Boolean(album) && on,
    staleTime: Infinity,
    retry: 1,
    refetchInterval: untilRead,
  });
  const data = useMemo<AlbumTracks | undefined>(() => {
    const d = q.data;
    return d?.tracks.some((t) => isHiddenName(hidden, t.name))
      ? { ...d, tracks: d.tracks.filter((t) => !isHiddenName(hidden, t.name)) }
      : d;
  }, [q.data, hidden]);
  return {
    data,
    loading: q.data === undefined && !q.isError,
    failed: q.data === undefined && q.isError,
    retry: () => void q.refetch(),
  };
}

/** Kept songs as the list has them now, without hidden channels and those deleted since. */
function asListed(
  kept: readonly Song[],
  { lib, complete }: Pick<MusicData, 'lib' | 'complete'>,
  lists: Pick<MusicState, 'earbump' | 'qmusic'>,
  hidden: ReadonlySet<string>
): Song[] {
  const all = complete
    ? new Set([...lists.earbump, ...lists.qmusic].map((s) => s.key))
    : null;
  return kept
    .filter(
      (s) =>
        !isHiddenName(hidden, s.name) &&
        (!all || s.source === 'qshare' || all.has(s.key))
    )
    .map((s) => lib.byKey.get(s.key) ?? s);
}

function useKeptSongs(
  what: 'liked' | 'recent',
  music: MusicData
): { songs: Song[]; ready: boolean } {
  const kept = useKept((s) => s[what]);
  const ready = useKept((s) => s.ready);
  const earbump = useMusicLists((s) => s.earbump);
  const qmusic = useMusicLists((s) => s.qmusic);
  const hidden = useHiddenKeys();
  const { lib, complete } = music;
  const songs = useMemo(
    () => asListed(kept, { lib, complete }, { earbump, qmusic }, hidden),
    [kept, lib, complete, earbump, qmusic, hidden]
  );
  return { songs, ready };
}
/** Liked songs, the last liked first; `ready` once they were read from this device. */
export const useLikedSongs = (music: MusicData) => useKeptSongs('liked', music);
/** The songs played last, the last one first. */
export const useRecentSongs = (music: MusicData) =>
  useKeptSongs('recent', music);

const VIDEOS = { categories: [3] };
/** Q-Tube's videos in its category Music, the newest first, page by page (as useFeed), without the ones that are talk by their title. */
export function useMusicVideos(on = true) {
  const q = useFeed(VIDEOS, on);
  const items = useMemo(
    () => q.items.filter((v) => !isTalk(v.title)),
    [q.items]
  );
  return { ...q, items };
}
