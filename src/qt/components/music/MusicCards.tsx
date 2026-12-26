// The cards of Music: albums, artists, genres, and a song as a card.
import clsx from 'clsx';
import { Play } from 'lucide-react';
import { memo } from 'react';
import { musicGenreName, type MusicGenre } from '../../lib/music/genres';
import { artistLabel } from '../../lib/music/keys';
import { albumPath, artistPath, genrePath } from '../../lib/music/paths';
import { playOrPause, playSongs, useSongState } from '../../lib/music/player';
import { useAlbumTracks } from '../../lib/music/queries';
import type { Album, Artist, Song } from '../../lib/music/types';
import { count } from '../../lib/music/words';
import { Link } from '../../lib/router';
import { GenreIcon } from './GenreIcon';
import { SongCover } from './SongCover';
import { SongStateIcon } from './SongStateIcon';
import { useOnScreen } from './useOnScreen';

/** An album: its picture and its tracks are in its document, which is read once the card is on screen. */
export const AlbumCard = memo(function AlbumCard({ album }: { album: Album }) {
  const [ref, visible] = useOnScreen<HTMLDivElement>();
  const { data } = useAlbumTracks(album, visible);
  const title = data?.title || album.title;
  const songs = data?.tracks.length || album.trackCount;
  const facts = [songs && count(songs, 'song'), album.year].filter(Boolean);
  return (
    <div className="mu-card" ref={ref}>
      <Link to={albumPath(album)} className="mu-card-link">
        <SongCover cover={data?.cover} visible={visible} className="mu-cover" />
        {/* Three lines: the end tells the parts of one release apart. */}
        <b className="mu-clamp">{title}</b>
        {album.artist && <span className="truncate">{album.artist}</span>}
        <span className="mu-by truncate">
          <span className="sr-only">Published by </span>
          {album.name}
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
          aria-label={`Play ${title}`}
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
    artist.songs && count(artist.songs, 'song'),
    artist.albums && count(artist.albums, 'album'),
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

/** A song as a card, in a sideways row: a press plays the row from it. */
export const SongCard = memo(function SongCard({
  songs,
  index,
}: {
  songs: readonly Song[];
  index: number;
}) {
  const [ref, visible] = useOnScreen<HTMLButtonElement>();
  const song = songs[index];
  const state = useSongState(song.key);
  const plays = state === 'playing' || state === 'getting';
  return (
    <button
      ref={ref}
      type="button"
      className="mu-card mu-card-link mu-song"
      data-state={state ?? undefined}
      aria-label={`${plays ? 'Pause' : 'Play'} ${song.title} by ${artistLabel(song)}, published by ${song.name}`}
      onClick={() => playOrPause(songs, index)}
    >
      <span className="mu-song-cover">
        <SongCover cover={song.cover} visible={visible} className="mu-cover" />
        <span className="mu-song-state">
          {state && <SongStateIcon state={state} />}
        </span>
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
          {songs ? count(songs, 'song') : count(albums, 'album')}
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
