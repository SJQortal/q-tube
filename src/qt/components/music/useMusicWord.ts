import { useEffect, useState } from 'react';
import { t, tr } from '../../lib/i18n.ts';
import {
  useMusicPlayer,
  useMusicTime,
  useSongNow,
} from '../../lib/music/player';
import { songFrom, songWait, type SongWait } from '../../lib/music/songWait';
import { useSongSrc } from '../../lib/music/videoFile';
import { useNodeStreams } from '../../lib/nodeStreams';
import { useStartWait } from '../../lib/useStartWait';

/** A song that starts within this long shows no wait. */
const WAIT_MS = 500;
/** The song is being fetched, and it takes a moment. */
export function useSlow(): boolean {
  const getting = useMusicPlayer((s) => s.on && s.getting);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!getting) return;
    const timer = window.setTimeout(() => setSlow(true), WAIT_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [getting]);
  return slow;
}

/** Why nothing is heard: the song is being fetched, or the player stopped. Null when all is well. */
export function useMusicWord(): (SongWait & { bad: boolean }) | null {
  const slow = useSlow();
  const percent = useMusicPlayer((s) => s.percent);
  const problem = useMusicPlayer((s) => s.problem);
  const heard = useMusicTime((s) => s.time > 1);
  const src = useSongSrc(useSongNow());
  // A node that streams says how long it takes, any other how much of the song it has.
  const streams = useNodeStreams();
  const waits = slow && streams;
  // Both stand still while it waits.
  const at = useMusicTime((s) => (waits ? s.time : 0));
  const length = useMusicTime((s) => (waits ? s.duration : 0));
  const wait = useStartWait(waits ? src : null, songFrom(at, length));
  if (problem) return { text: tr(problem), spoken: tr(problem), bad: true };
  if (!slow) return null;
  if (streams) return { ...songWait(wait, heard), bad: false };
  const spoken = t('Getting this song…');
  return {
    text: percent ? t('Getting this song… {percent}%', { percent }) : spoken,
    spoken,
    bad: false,
  };
}
