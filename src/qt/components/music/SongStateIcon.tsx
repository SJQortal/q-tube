import { AudioLines, Loader2, Pause, Play } from 'lucide-react';
import type { SongState } from '../../lib/music/player';

/**
 * Over the picture of the song in the player: it plays, is on its way, or is paused. All other songs
 * have a triangle the style draws (styles/music.css), not an icon: there are thousands of rows.
 */
export function SongStateIcon({ state }: { state: NonNullable<SongState> }) {
  if (state === 'getting') return <Loader2 className="ss-wait" />;
  if (state !== 'playing')
    return <Play className="ss-do" fill="currentColor" />;
  return (
    <>
      <AudioLines className="ss-on" />
      <Pause className="ss-do" fill="currentColor" />
    </>
  );
}
