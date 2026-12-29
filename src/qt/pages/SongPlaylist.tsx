// The page of a playlist with songs: they and its videos play in the music player, one after the
// other (a video as its sound). Nothing starts by itself. A video of it opens in the watch page as
// a playlist of videos does, at `?i=<its place among the videos>` (pages/Watch.tsx).
import clsx from 'clsx';
import { Film, ListEnd, MonitorPlay, Pencil, Share2 } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Ago } from '../components/Ago';
import { FindIn, NothingHere } from '../components/music/FindIn';
import { useFindIn } from '../components/music/useFindIn';
import { LongList } from '../components/music/LongList';
import { SongRow } from '../components/music/SongList';
import { SongMenu } from '../components/music/SongMenu';
import { SONG_ROW } from '../components/music/songRow';
import { SongStateIcon } from '../components/music/SongStateIcon';
import {
  openPlaylistEditor,
  playlistLink,
} from '../components/playlist/actions';
import { SavePlaylistButton } from '../components/playlist/PlaylistCardMenu';
import { Comments } from '../components/QSocial';
import { Avatar, Button, EmptyState } from '../components/ui';
import { Thumb, useVisible } from '../components/VideoCard';
import { copyAndSay } from '../lib/clipboard';
import { useKeep } from '../lib/gone';
import { t, tc } from '../lib/i18n.ts';
import {
  artistLabel,
  songsWith,
  useKnowsArtist,
  useMusic,
  useMusicVideos,
  videoKeyOf,
  type Song,
} from '../lib/music';
import {
  addToQueue,
  playOrPause,
  useSongState,
  watchVideo,
} from '../lib/music/player';
import { songOfVideo } from '../lib/music/videoSong';
import { listedPlace } from '../lib/playlistOrder.ts';
import { mixed, playlistCount } from '../lib/playlistSongs.ts';
import { useCard } from '../lib/queries';
import { channelPath, Link, playlistPath } from '../lib/router';
import { isMine } from '../lib/service';
import { toast, useSettings } from '../lib/store';
import { threadFor } from '../lib/threads';
import type { Playlist, PlaylistItem } from '../lib/types';
import { About, Hero, PlayAll } from './Music';

interface Row {
  key: string;
  song: Song;
  /** A video, with its place among the videos. */
  video?: PlaylistItem;
  at?: number;
  /** Neither the playlist nor Music has the title of this video. */
  unnamed?: boolean;
}
/** The titles read since, by videoKeyOf. */
type Titles = Readonly<Record<string, string>>;

/** What the playlist itself calls a video. */
const ownTitle = (v: PlaylistItem) =>
  v.label || v.episodeTitle || v.playlistTitle;

/** Its songs and videos in their order, with what Music knows of them. Deleted videos are left out. */
function useRows(pl: Playlist, titles: Titles): Row[] {
  const { byKey } = useMusic().lib;
  const { videos: known } = useMusicVideos();
  const knows = useKnowsArtist();
  const keep = useKeep();
  return useMemo(() => {
    const listings = new Map(known.map((x) => [videoKeyOf(x.v), x.v]));
    const times = new Map<string, number>();
    // One can be in it twice.
    const keyOf = (song: Song) => {
      const n = (times.get(song.key) ?? 0) + 1;
      times.set(song.key, n);
      return n > 1 ? `${song.key} ${n}` : song.key;
    };
    return mixed(pl.videos, pl.songs).flatMap((x): Row[] => {
      if ('song' in x) {
        const { title, artist, album } = x.song;
        const inMusic = byKey.get(x.song.key);
        const song = inMusic
          ? {
              ...inMusic,
              title,
              artist: artist ?? inMusic.artist,
              album: album ?? inMusic.album,
            }
          : x.song;
        return [{ key: keyOf(song), song }];
      }
      const { video, at } = x;
      if (!keep(video.name, video.metadataId)) return [];
      const listing = listings.get(videoKeyOf(video));
      const title = ownTitle(video) || listing?.title;
      const song = songOfVideo(
        {
          name: video.name,
          metadataId: video.metadataId,
          title: title || titles[videoKeyOf(video)] || video.title,
          created: listing?.created,
        },
        knows
      );
      return [{ key: keyOf(song), song, video, at, unnamed: !title }];
    });
  }, [pl, titles, byKey, known, knows, keep]);
}

export default function SongPlaylistPage({
  pl,
  places,
}: {
  pl: Playlist;
  /** Where its videos are in the playlist, when some are left out (useShownPlaylist). */
  places: readonly number[] | null;
}) {
  // The rows on screen read what such a video is called: the player says it too.
  const [titles, setTitles] = useState<Titles>({});
  const onTitle = useCallback(
    (v: PlaylistItem, title: string) =>
      setTitles((all) =>
        all[videoKeyOf(v)] === title ? all : { ...all, [videoKeyOf(v)]: title }
      ),
    []
  );
  const all = useRows(pl, titles);
  const find = useFindIn(playlistPath(pl.name, pl.identifier));
  const { words } = find;
  const rows = useMemo(() => {
    if (!words) return all;
    const has = new Set(
      songsWith(
        all.map((r) => r.song),
        words
      )
    );
    return all.filter((r) => has.has(r.song));
  }, [all, words]);
  const songs = useMemo(() => rows.map((r) => r.song), [rows]);
  const videos = all.filter((r) => r.video).length;
  const showComments = useSettings((s) => s.showComments);
  const { title } = pl;
  useEffect(() => {
    document.title = `${title} · Q-Tube`;
    return () => {
      document.title = 'Q-Tube';
    };
  }, [title]);
  const thread = useMemo(() => {
    const { name, identifier, commentsId } = pl;
    const of = threadFor({
      ref: { service: 'PLAYLIST', name, identifier },
      commentsId,
    });
    // (No movie or series: Subscreen has no page of it.)
    return of && { ...of, screen: false };
  }, [pl]);
  return (
    <div className="song-playlist">
      <Hero
        cover={all.find((r) => r.song.cover)?.song.cover}
        picture={pl.image}
        title={title}
        actions={
          <>
            <PlayAll songs={songs} />
            {songs.length > 0 && (
              <Button
                size="sm"
                icon={<ListEnd />}
                onClick={() => addToQueue(songs)}
              >
                {t('Add to queue')}
              </Button>
            )}
            <SavePlaylistButton
              p={{
                name: pl.name,
                identifier: pl.identifier,
                title,
                created: pl.created,
              }}
            />
            <Button
              size="sm"
              icon={<Share2 />}
              aria-label={t('Share: copy playlist link')}
              data-tip={t('Copy playlist link')}
              onClick={() =>
                copyAndSay(playlistLink(pl, pl.songs?.length), () =>
                  toast.success(
                    t('Playlist link copied'),
                    t('Paste it in Q-Chat, a Q-App or a message.')
                  )
                )
              }
            >
              {tc('verb', 'Share')}
            </Button>
            {isMine(pl.name) && (
              <Button
                size="sm"
                icon={<Pencil />}
                onClick={() =>
                  openPlaylistEditor({
                    mode: 'edit',
                    name: pl.name,
                    identifier: pl.identifier,
                  })
                }
              >
                {tc('verb', 'Edit')}
              </Button>
            )}
          </>
        }
      >
        <Link to={channelPath(pl.name)} className="spl-channel">
          <Avatar name={pl.name} size={24} ring="tap" />
          <span className="truncate">{pl.name}</span>
        </Link>
        <p className="muted">
          <span className="mu-fact">
            {playlistCount(videos, all.length - videos)}
          </span>
          {pl.created ? (
            <span className="mu-fact">
              <Ago at={pl.created} />
            </span>
          ) : null}
        </p>
      </Hero>
      {pl.description && <About text={pl.description} />}
      <FindIn
        find={find}
        of={all.length}
        placeholder={t('Search this playlist')}
        title={title}
      />
      {rows.length ? (
        <LongList
          className={clsx('song-list', videos > 0 && 'spl-mixed')}
          count={rows.length}
          rowHeight={SONG_ROW}
          rowKey={(i) => rows[i].key}
          label={title}
        >
          {(i) => {
            const { video, at, unnamed } = rows[i];
            return video ? (
              <VideoRow
                songs={songs}
                index={i}
                video={video}
                onTitle={unnamed ? onTitle : undefined}
                to={`${playlistPath(pl.name, pl.identifier)}?i=${listedPlace(places, at!)}`}
              />
            ) : (
              <SongRow songs={songs} index={i} />
            );
          }}
        </LongList>
      ) : words ? (
        <NothingHere words={words} />
      ) : (
        <EmptyState icon={<Film />} title={t('This playlist is empty.')} />
      )}
      {showComments && thread && (
        <Comments
          metadataId={thread.primary}
          owner={pl.name}
          thread={thread}
          superlike={null}
        />
      )}
    </div>
  );
}

/** A video among the songs: a press plays its sound in their order, its button opens it as a video (`to`). */
const VideoRow = memo(function VideoRow({
  songs,
  index,
  video,
  onTitle,
  to,
}: {
  songs: readonly Song[];
  index: number;
  video: PlaylistItem;
  onTitle?: (video: PlaylistItem, title: string) => void;
  to: string;
}) {
  const [ref, visible] = useVisible<HTMLDivElement>('300px');
  const { data: card } = useCard(video.name, video.metadataId, visible, true);
  const title = card?.title;
  useEffect(() => {
    if (title) onTitle?.(video, title);
  }, [video, title, onTitle]);
  const song = songs[index];
  const state = useSongState(song.key);
  const plays = state === 'playing' || state === 'getting';
  const said = {
    title: song.title,
    artist: artistLabel(song),
    name: song.name,
  };
  return (
    <div ref={ref} className="song-row" data-state={state ?? undefined}>
      <span className="sr-lead" aria-hidden="true">
        <Thumb
          name={video.name}
          metadataId={video.metadataId}
          visible={visible}
          hoverable={false}
        />
        <span className="sr-state">
          {state && <SongStateIcon state={state} />}
        </span>
      </span>
      <span className="sr-text">
        <button
          type="button"
          className="sr-play truncate"
          aria-label={
            plays
              ? t('Pause {title} by {artist}, published by {name}', said)
              : t('Play {title} by {artist}, published by {name}', said)
          }
          aria-current={state ? 'true' : undefined}
          onClick={() => playOrPause(songs, index)}
        >
          {song.title}
        </button>
        <span className="sr-line">
          {song.artist && (
            <span className="sr-artist truncate">{song.artist}</span>
          )}
          <span className="sr-by-short truncate" aria-hidden="true">
            {song.name}
          </span>
        </span>
      </span>
      <span className="sr-about truncate">
        <Film className="spl-film" aria-hidden="true" />
        {t('Video')}
      </span>
      <Link
        to={channelPath(song.name)}
        className="sr-by truncate"
        tabIndex={-1}
        data-tip={t('Published by {name}', { name: song.name })}
      >
        {song.name}
      </Link>
      <span className="sr-when">
        {song.created ? <Ago at={song.created} /> : null}
      </span>
      <Link
        to={to}
        className="icon-btn spl-watch"
        aria-label={t('Watch {title}', { title: song.title })}
        data-tip={t('Watch the video')}
        onClick={(e) => {
          // The one in the player: from where its sound is.
          if (!state || e.metaKey || e.ctrlKey || e.shiftKey) return;
          e.preventDefault();
          watchVideo(song, to);
        }}
      >
        <MonitorPlay />
      </Link>
      <SongMenu song={song} playing={plays} />
    </div>
  );
});
