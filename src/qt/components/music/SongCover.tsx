import clsx from 'clsx';
import { Music2 } from 'lucide-react';
import { useCover } from '../../lib/music/covers';
import type { MusicFile } from '../../lib/music/types';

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
