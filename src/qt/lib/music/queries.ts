// Music for its pages: hooks over the lists (store.ts), as the account and the hidden channels
// have them now.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useHiddenKeys } from '../hidden';
import { isHiddenName } from '../hiddenNames.ts';
import { useKeep } from '../gone';
import { musicVideos } from '../service';
import type { MusicGenre } from './genres.ts';
import { useKept } from './kept';
import { stampOf } from './keys.ts';
import { buildLibrary, EMPTY_LIBRARY, type MusicLibrary } from './library.ts';
import { artistPath, musicVideosPath } from './paths.ts';
import {
  followMusic,
  readAlbum,
  refreshMusic,
  useMusicLists,
  type MusicState,
} from './store';
import { artistKey, isTalk } from './text.ts';
import type { Album, AlbumTracks, MusicVideo, Song } from './types.ts';
import {
  genresOfArtists,
  kindOfKnown,
  kindsOfVideos,
  readKinds,
} from './videoKinds.ts';
import { videoKeyOf } from './videoQueue.ts';
import { isVideoSong } from './videoSong.ts';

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
  hidden: ReadonlySet<string>,
  keep: (name: string, id: string) => boolean
): Song[] {
  const all = complete
    ? new Set([...lists.earbump, ...lists.qmusic].map((s) => s.key))
    : null;
  return kept
    .filter(
      (s) =>
        !isHiddenName(hidden, s.name) &&
        (isVideoSong(s)
          ? keep(s.name, s.identifier)
          : !all || s.source === 'qshare' || all.has(s.key))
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
  const keep = useKeep();
  const { lib, complete } = music;
  const songs = useMemo(
    () => asListed(kept, { lib, complete }, { earbump, qmusic }, hidden, keep),
    [kept, lib, complete, earbump, qmusic, hidden, keep]
  );
  return { songs, ready };
}
/** Liked songs, the last liked first; `ready` once they were read from this device. */
export const useLikedSongs = (music: MusicData) => useKeptSongs('liked', music);
/** The songs played last, the last one first. */
export const useRecentSongs = (music: MusicData) =>
  useKeptSongs('recent', music);

const NO_VIDEOS: readonly MusicVideo[] = [];

/** Made once for all that show them: the same list as long as it has the same videos. */
let shown: readonly MusicVideo[] = NO_VIDEOS;
function shownVideos(
  data: readonly MusicVideo[] | undefined,
  hidden: ReadonlySet<string>,
  keep: (name: string, id: string) => boolean
): readonly MusicVideo[] {
  const videos =
    data?.filter(
      ({ v }) =>
        !isTalk(v.title) &&
        !isHiddenName(hidden, v.name) &&
        keep(v.name, v.metadataId)
    ) ?? NO_VIDEOS;
  if (
    videos.length !== shown.length ||
    videos.some((video, i) => video !== shown[i])
  )
    shown = videos;
  return shown;
}

/**
 * Q-Tube's videos in its category Music, the newest first, without hidden channels and those that
 * are talk by their title. The same list until something in it changes.
 */
export function useMusicVideos() {
  const hidden = useHiddenKeys();
  const keep = useKeep();
  const q = useQuery({
    queryKey: ['music-videos'],
    queryFn: musicVideos,
    staleTime: 2 * 60_000,
    gcTime: 30 * 60_000,
  });
  const { data } = q;
  const videos = useMemo(
    () => shownVideos(data, hidden, keep),
    [data, hidden, keep]
  );
  return {
    videos,
    loading: q.isLoading,
    error: videos.length ? null : q.error,
    refetch: q.refetch,
  };
}

/** What kind of music each video has, by its videoKeyOf. */
export type VideoKinds = ReadonlyMap<string, readonly MusicGenre[]>;

/** Made once for all that show them. */
let sorted: { from: readonly unknown[]; kinds: VideoKinds } | null = null;
function kindsFrom(
  videos: readonly MusicVideo[],
  lib: MusicLibrary
): VideoKinds {
  const from = [videos, lib.songs, lib.tracks];
  if (!sorted || sorted.from.some((x, i) => x !== from[i])) {
    const songs = [...lib.songs, ...lib.tracks];
    const kinds = kindsOfVideos(
      videos,
      genresOfArtists(songs),
      genresOfArtists(songs, true)
    );
    sorted = {
      from,
      kinds: new Map(videos.map(({ v }, i) => [videoKeyOf(v), kinds[i]])),
    };
  }
  return sorted.kinds;
}

/** What kind of music these have; null while it is being read, a little at a time. */
export function useVideoKinds(
  videos: readonly MusicVideo[]
): VideoKinds | null {
  const { lib } = useMusic();
  const [done, setDone] = useState<readonly MusicVideo[] | null>(() =>
    // (Nothing is read here: whether they all were already.)
    videos.length && readKinds(videos, 0) ? videos : null
  );
  useEffect(() => {
    let timer = 0;
    const read = () => {
      if (readKinds(videos, 8)) setDone(videos);
      else timer = window.setTimeout(read);
    };
    read();
    return () => clearTimeout(timer);
  }, [videos]);
  // Another list has mostly the same videos: what is known of them stays until it is read as well.
  const { songs, tracks } = lib;
  return useMemo(
    () => (done ? kindsFrom(done, { ...EMPTY_LIBRARY, songs, tracks }) : null),
    [done, songs, tracks]
  );
}

/** Whether an artist of this key has songs here, or is one that many know. */
export type KnowsArtist = (key: string) => boolean;
/** One for each list of artists: the same function until they change. */
const known = new WeakMap<MusicLibrary['artists'], KnowsArtist>();
function knowsOf(artists: MusicLibrary['artists']): KnowsArtist {
  const had = known.get(artists);
  if (had) return had;
  const keys = new Set(artists.map((a) => a.key));
  const knows = (key: string) => keys.has(key) || kindOfKnown(key) !== null;
  known.set(artists, knows);
  return knows;
}
/** For splitVideoTitle. */
export const useKnowsArtist = (): KnowsArtist =>
  knowsOf(useMusic().lib.artists);
/** The same outside of Music, by the lists read so far: none is read for it. */
export const knowsArtistNow = (): KnowsArtist =>
  knowsOf((made?.lib ?? EMPTY_LIBRARY).artists);

/** The page of a song's artist. One of whom only videos are here has none of its own: their videos. */
export function pageOfArtist(song: Song, artist: string): string {
  const key = artistKey(artist);
  return isVideoSong(song) && !made?.lib.artists.some((a) => a.key === key)
    ? musicVideosPath(null, artist)
    : artistPath(artist);
}
