import clsx from 'clsx';
import { memo } from 'react';
import { t } from '../../lib/i18n.ts';
import { musicGenreName } from '../../lib/music/genres';
import { artistLabel } from '../../lib/music/keys';
import { albumPath, genrePath, musicPath } from '../../lib/music/paths';
import { playOrPause, useSongState } from '../../lib/music/player';
import { pageOfArtist } from '../../lib/music/queries';
import type { Song } from '../../lib/music/types';
import { isVideoSong } from '../../lib/music/videoSong';
import { channelPath, Link } from '../../lib/router';
import { Ago } from '../Ago';
import { LongList } from './LongList';
import { LikeSong } from './MusicControls';
import { CoverOfSong } from './SongCover';
import { SongMenu } from './SongMenu';
import { SONG_ROW } from './songRow';
import { SongStateIcon } from './SongStateIcon';

/** The page of the share a track is in. */
function shareOf(albumKey: string): string {
  const at = albumKey.lastIndexOf('/');
  return albumPath({
    name: albumKey.slice(0, at),
    identifier: albumKey.slice(at + 1),
  });
}

/** What the album's column says: the album, or without one the genre. */
function About({ song }: { song: Song }) {
  if (song.album)
    return song.albumKey ? (
      <Link to={shareOf(song.albumKey)} tabIndex={-1}>
        {song.album}
      </Link>
    ) : (
      song.album
    );
  if (isVideoSong(song))
    return (
      <Link to={musicPath('videos')} tabIndex={-1}>
        {t('Music videos')}
      </Link>
    );
  const genre = song.genres[0];
  return genre ? (
    <Link to={genrePath(genre)} tabIndex={-1}>
      {musicGenreName(genre)}
    </Link>
  ) : null;
}

/**
 * One song of a list. The whole row plays it (the list goes on from there) or pauses it. Its artist
 * and its publisher are links for the mouse; the keyboard and a finger have them in its menu, so
 * that a row has few Tab stops and a tap always plays. `songs`: the list it is number `index` of.
 */
export const SongRow = memo(function SongRow({
  songs,
  index,
  inAlbum,
  marked,
  resume,
  onRemove,
  removeLabel,
}: {
  songs: readonly Song[];
  index: number;
  /** In its own album: its number for the picture, which is the same for all. */
  inAlbum?: boolean;
  /** The song a link was of. */
  marked?: boolean;
  /** A long one goes on where it was left. */
  resume?: boolean;
  onRemove?: (song: Song) => void;
  removeLabel?: string;
}) {
  const song = songs[index];
  const state = useSongState(song.key);
  const plays = state === 'playing' || state === 'getting';
  const said = {
    title: song.title,
    artist: artistLabel(song),
    name: song.name,
  };
  return (
    <div
      className={clsx('song-row', inAlbum && 'in-album', marked && 'marked')}
      data-state={state ?? undefined}
    >
      <span className="sr-lead" aria-hidden="true">
        {inAlbum ? (
          <span className="sr-number">{song.track ?? index + 1}</span>
        ) : (
          <CoverOfSong song={song} className="sr-cover" />
        )}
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
          onClick={() => playOrPause(songs, index, resume)}
        >
          {song.title}
        </button>
        <span className="sr-line">
          {song.artist ? (
            <Link
              to={pageOfArtist(song, song.artist)}
              className="sr-artist truncate"
              tabIndex={-1}
            >
              {song.artist}
            </Link>
          ) : (
            <span className="sr-artist truncate">{artistLabel(song)}</span>
          )}
          <span className="sr-by-short truncate" aria-hidden="true">
            {song.name}
          </span>
        </span>
      </span>
      {!inAlbum && (
        <span className="sr-about truncate">
          <About song={song} />
        </span>
      )}
      <Link
        to={channelPath(song.name)}
        className="sr-by truncate"
        tabIndex={-1}
        data-tip={t('Published by {name}', { name: song.name })}
      >
        {song.name}
      </Link>
      {!inAlbum && (
        <span className="sr-when">
          {song.created ? <Ago at={song.created} /> : null}
        </span>
      )}
      <LikeSong song={song} />
      <SongMenu
        song={song}
        playing={plays}
        onRemove={onRemove && (() => onRemove(song))}
        removeLabel={removeLabel}
      />
    </div>
  );
});

/** Any number of songs under each other. */
export function SongList({
  songs,
  label,
  marked,
  ...row
}: {
  songs: readonly Song[];
  label: string;
  inAlbum?: boolean;
  /** The key of the song a link was of. */
  marked?: string;
  /** Long ones go on where they were left. */
  resume?: boolean;
  onRemove?: (song: Song) => void;
  removeLabel?: string;
}) {
  return (
    <LongList
      className="song-list"
      count={songs.length}
      rowHeight={SONG_ROW}
      rowKey={(i) => songs[i].key}
      label={label}
    >
      {(i) => (
        <SongRow
          songs={songs}
          index={i}
          marked={marked === songs[i].key}
          {...row}
        />
      )}
    </LongList>
  );
}
