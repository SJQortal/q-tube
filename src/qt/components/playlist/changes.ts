// Ticks in "Save to…": which changes to your published playlists are waiting or being published.
// Kept outside the menu, so closing it, or opening it on another video, shows the same state.
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { limiter } from '../../lib/core';
import { t } from '../../lib/i18n.ts';
import type { Song } from '../../lib/music/types.ts';
import { readPlaces } from '../../lib/playlistSongs.ts';
import { playlistChanged, queryClient } from '../../lib/queries';
import { inPlaylistOrder, playlistBodyNow, playlistSource, publishPlaylist } from '../../lib/service';
import { errorText, isHubDecline, toast } from '../../lib/store';
import { lists, listsSong, withSong, withVideo } from './playlistDoc';

interface PlaylistId {
  name: string;
  identifier: string;
}
interface VideoId {
  name: string;
  metadataId: string;
}
/** What a playlist lists: a video, or a song of Music. */
export type Listable = VideoId | { song: Song };

const playlistKey = (p: PlaylistId) => `${p.name.toLowerCase()}/${p.identifier}`;
const videoKey = (v: VideoId) => `${v.name.toLowerCase()}/${v.metadataId}`;
const songKey = (s: Song) => `${s.service}/${s.name.toLowerCase()}/${s.identifier}`;
const itemKey = (x: Listable) => ('song' in x ? songKey(x.song) : videoKey(x));

/** Playlist → video or song → what it is being changed to (true: added, false: taken out). */
const useRunning = create<Record<string, Record<string, boolean>>>(() => ({}));

function mark(p: PlaylistId, x: Listable, to: boolean | null): void {
  useRunning.setState((all) => {
    const one = { ...all[playlistKey(p)] };
    if (to === null) delete one[itemKey(x)];
    else one[itemKey(x)] = to;
    return { [playlistKey(p)]: one };
  });
}

/** The change of this one in the playlist that is waiting or being published (undefined: none), and whether another's is. */
export function useRunningChange(p: PlaylistId, x: Listable): { to: boolean | undefined; others: boolean } {
  const to = useRunning((all) => all[playlistKey(p)]?.[itemKey(x)]);
  const n = useRunning((all) => Object.keys(all[playlistKey(p)] ?? {}).length);
  return { to, others: n > (to === undefined ? 0 : 1) };
}

/** True while a change to the playlist from "Save to…" is waiting or being published. */
export const usePlaylistBusy = (p: PlaylistId) => useRunning((all) => Object.keys(all[playlistKey(p)] ?? {}).length > 0);

/** What a row of "Save to…" needs of a playlist (its picture is not kept). */
interface Contents {
  title: string;
  removed: boolean;
  /** How many videos and songs, and the itemKey of each. */
  videos: number;
  songs: number;
  items: string[];
}

function contentsOf(doc: Record<string, unknown> | null): Contents {
  const { videos, songs } = readPlaces(doc, (x) => {
    const e = x as Record<string, unknown> | null;
    const name = typeof e?.name === 'string' ? e.name.trim() : '';
    const id = typeof e?.identifier === 'string' ? e.identifier.trim() : '';
    return name && id ? videoKey({ name, metadataId: id.endsWith('_metadata') ? id : `${id}_metadata` }) : null;
  });
  return { title: typeof doc?.title === 'string' ? doc.title.trim() : '', removed: !doc, videos: videos.length, songs: songs.length, items: [...videos, ...songs.map((s) => songKey(s.song))] };
}

const contentsKey = (p: PlaylistId) => ['playlist-now', p.name, p.identifier] as const;
const readSlot = limiter(3);

/** A playlist's title and what it lists, read while its row is in view, three playlists at a time. */
export function usePlaylistContents(p: PlaylistId, visible: boolean) {
  return useQuery({
    queryKey: contentsKey(p),
    queryFn: ({ signal }) =>
      readSlot(async () => {
        // Its turn may come after the row is gone (the menu closed, the filter changed).
        if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
        return contentsOf((await playlistBodyNow(p.name, p.identifier)).doc);
      }),
    enabled: visible,
    staleTime: 60_000,
  });
}

export const isListed = (c: Contents | undefined, x: Listable) => Boolean(c?.items.includes(itemKey(x)));

/** Add a video or a song to one of your published playlists, or take it out: the playlist is published again, after the changes to it before this one. */
export async function setInPlaylist(p: PlaylistId & { title: string }, x: Listable, on: boolean): Promise<void> {
  if (useRunning.getState()[playlistKey(p)]?.[itemKey(x)] !== undefined) return;
  mark(p, x, on);
  try {
    const { doc, published } = await inPlaylistOrder(p.name, p.identifier, async () => {
      const src = await playlistSource(p.name, p.identifier);
      const isIn = 'song' in x ? listsSong(src.doc, x.song) : lists(src.doc, x);
      if (!src.removed && isIn === on) return { doc: src.doc, published: false };
      const r = await ('song' in x ? withSong(src, x.song, on) : withVideo(src, x, on));
      await publishPlaylist(r);
      return { doc: r.body, published: true };
    });
    queryClient.setQueryData(contentsKey(p), contentsOf(doc));
    if (published) {
      playlistChanged(p.name, p.identifier);
      toast.success(on ? t('Added to “{title}”', { title: p.title }) : t('Removed from “{title}”', { title: p.title }), t('The playlist was published again. Others see it within a minute or so.'));
    } else toast.info(on ? t('Already in “{title}”', { title: p.title }) : t('Not in “{title}”', { title: p.title }), t('Nothing was published.'));
  } catch (e) {
    if (!isHubDecline(e)) toast.error(on ? t('Could not add it to “{title}”', { title: p.title }) : t('Could not take it out of “{title}”', { title: p.title }), errorText(e));
  } finally {
    mark(p, x, null);
  }
}
