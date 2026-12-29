// The cards of Music: albums, artists, genres, and a song as a card.
import clsx from 'clsx';
import { Play } from 'lucide-react';
import { memo } from 'react';
import { t, tn } from '../../lib/i18n.ts';
import { musicGenreName, type MusicGenre } from '../../lib/music/genres';
import { artistLabel } from '../../lib/music/keys';
import { albumPath, artistPath, genrePath } from '../../lib/music/paths';
import { playOrPause, playSongs, useSongState } from '../../lib/music/player';
import { useAlbumTracks } from '../../lib/music/queries';
import type { Album, Artist, Song } from '../../lib/music/types';
import { Link } from '../../lib/router';
import { GenreIcon } from './GenreIcon';
import { CoverOfSong, SongCover } from './SongCover';
import { SongStateIcon } from './SongStateIcon';
import { useOnScreen } from './useOnScreen';
import { useSongShare } from './useSongShare';

const songCount = (n: number): string => tn(n, '{n} song', '{n} songs');
const albumCount = (n: number): string => tn(n, '{n} album', '{n} albums');

/** An album: its picture and its tracks are in its document, which is read once the card is on screen. */
export const AlbumCard = memo(function AlbumCard({ album }: { album: Album }) {
  const [ref, visible] = useOnScreen<HTMLDivElement>();
  const { data } = useAlbumTracks(album, visible);
  const title = data?.title || album.title;
  const songs = data?.tracks.length || album.trackCount;
  const facts = [songs && songCount(songs), album.year].filter(Boolean);
  return (
    <div className="mu-card" ref={ref}>
      <Link to={albumPath(album)} className="mu-card-link">
        <SongCover cover={data?.cover} visible={visible} className="mu-cover" />
        {/* Three lines: the end tells the parts of one release apart. */}
        <b className="mu-clamp">{title}</b>
        {album.artist && <span className="truncate">{album.artist}</span>}
        <span className="mu-by truncate">
          <span className="sr-only">
            {t('Published by {name}', { name: album.name })}
          </span>
          <span aria-hidden="true">{album.name}</span>
        </span>
        {facts.length > 0 && (
          <span className="truncate">{facts.join(' · ')}</span>
        )}
      </Link>
      {data && data.tracks.length > 0 && (
        <button
          type="button"
          className="mu-card-play"
          // Its page has the same button: no second Tab stop on each card.
          tabIndex={-1}
          aria-label={t('Play {title}', { title })}
          onClick={() => playSongs(data.tracks, { start: 0, shuffle: false })}
        >
          <Play fill="currentColor" />
        </button>
      )}
    </div>
  );
});

export const ArtistCard = memo(function ArtistCard({
  artist,
}: {
  artist: Artist;
}) {
  const [ref, visible] = useOnScreen<HTMLDivElement>();
  const has = [
    artist.songs && songCount(artist.songs),
    artist.albums && albumCount(artist.albums),
  ].filter(Boolean);
  return (
    <div className="mu-card mu-artist" ref={ref}>
      <Link to={artistPath(artist.key)} className="mu-card-link">
        <SongCover
          cover={artist.cover}
          visible={visible}
          className="mu-cover"
        />
        <b className="clamp-2">{artist.name}</b>
        <span className="truncate">{has.join(' · ')}</span>
      </Link>
    </div>
  );
});

/**
 * A song as a card, in a sideways row: a press plays the row from it. `resume`: a long one goes on
 * where it was left, and the card shows how far that is.
 */
export const SongCard = memo(function SongCard({
  songs,
  index,
  resume = false,
}: {
  songs: readonly Song[];
  index: number;
  resume?: boolean;
}) {
  const [ref, visible] = useOnScreen<HTMLButtonElement>();
  const song = songs[index];
  const state = useSongState(song.key);
  const share = useSongShare(song.key, state !== null, resume);
  const plays = state === 'playing' || state === 'getting';
  const said = {
    title: song.title,
    artist: artistLabel(song),
    name: song.name,
  };
  return (
    <button
      ref={ref}
      type="button"
      className="mu-card mu-card-link mu-song"
      data-state={state ?? undefined}
      aria-label={
        plays
          ? t('Pause {title} by {artist}, published by {name}', said)
          : t('Play {title} by {artist}, published by {name}', said)
      }
      onClick={() => playOrPause(songs, index, resume)}
    >
      <span className="mu-song-cover">
        <CoverOfSong song={song} visible={visible} className="mu-cover" />
        <span className="mu-song-state">
          {state && <SongStateIcon state={state} />}
        </span>
        {share !== null && (
          <span className="mu-heard">
            <i style={{ width: `${share * 100}%` }} />
          </span>
        )}
      </span>
      <b className="truncate">{song.title}</b>
      <span className="truncate">{artistLabel(song)}</span>
      <span className="mu-by truncate">{song.name}</span>
    </button>
  );
});

export function GenreTile({
  genre,
  songs,
  albums,
}: {
  genre: MusicGenre;
  songs: number;
  albums: number;
}) {
  return (
    <Link to={genrePath(genre)} className="mu-genre">
      <GenreIcon genre={genre} />
      <span className="mu-genre-text">
        <b className="truncate">{musicGenreName(genre)}</b>
        <span className="truncate">
          {songs ? songCount(songs) : albumCount(albums)}
        </span>
      </span>
    </Link>
  );
}

/** While they load: as many quiet cards. */
export function CardsWait({
  n = 8,
  className,
}: {
  n?: number;
  className?: string;
}) {
  return Array.from({ length: n }, (_, i) => (
    <div key={i} className={clsx('mu-card', className)} aria-hidden="true">
      <span className="skeleton mu-cover" />
      <span className="skeleton mu-line" />
      <span className="skeleton mu-line short" />
    </div>
  ));
}
