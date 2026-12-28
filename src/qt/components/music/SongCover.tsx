import clsx from 'clsx';
import { Music2 } from 'lucide-react';
import { useCheckWhenShown } from '../../lib/gone';
import { useCover } from '../../lib/music/covers';
import type { MusicFile, Song } from '../../lib/music/types';
import { isVideoSong, videoOfSong } from '../../lib/music/videoSong';
import { usePoster } from '../../lib/queries';

/**
 * The picture of a song or an album: a quiet square with a note until it has come, and for good
 * when there is none. As big as `className` makes it (styles/music-player.css). `visible`: it is
 * asked for only while it is on screen.
 */
export function SongCover({
  cover,
  visible = true,
  className,
}: {
  cover: MusicFile | null | undefined;
  visible?: boolean;
  className?: string;
}) {
  const src = useCover(cover, visible);
  return (
    <span className={clsx('song-cover', className)} aria-hidden="true">
      {src ? (
        <img src={src} alt="" decoding="async" draggable={false} />
      ) : (
        <Music2 />
      )}
    </span>
  );
}

/** The picture of a song; of a music video the one its card shows. `whole`: that one is not cut to the square. */
export function CoverOfSong({
  song,
  whole,
  ...as
}: {
  song: Song;
  visible?: boolean;
  className?: string;
  whole?: boolean;
}) {
  return isVideoSong(song) ? (
    <VideoCover song={song} whole={whole} {...as} />
  ) : (
    <SongCover cover={song.cover} {...as} />
  );
}

function VideoCover({
  song,
  visible = true,
  className,
  whole,
}: {
  song: Song;
  visible?: boolean;
  className?: string;
  whole?: boolean;
}) {
  const { name, metadataId } = videoOfSong(song);
  // It is kept on this device: it may have been deleted since.
  useCheckWhenShown(name, metadataId, visible);
  const { data: src } = usePoster(name, metadataId, visible);
  return (
    <span
      className={clsx('song-cover', whole && 'whole', className)}
      aria-hidden="true"
    >
      {src ? (
        <>
          {whole && (
            <img src={src} alt="" className="sc-fill" draggable={false} />
          )}
          <img src={src} alt="" decoding="async" draggable={false} />
        </>
      ) : (
        <Music2 />
      )}
    </span>
  );
}
