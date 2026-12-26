import { useEffect, useState } from 'react';
import { useMusicPlayer } from '../../lib/music/player';

/** A song that starts within this long shows no wait. */
const WAIT_MS = 500;
/** The song is being fetched, and it takes a moment. */
export function useSlow(): boolean {
  const getting = useMusicPlayer((s) => s.on && s.getting);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!getting) return;
    const t = window.setTimeout(() => setSlow(true), WAIT_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [getting]);
  return slow;
}

/** Why nothing is heard: the song is being fetched, or the player stopped. Null when all is well. */
export function useMusicWord(): { text: string; bad: boolean } | null {
  const slow = useSlow();
  const percent = useMusicPlayer((s) => s.percent);
  const problem = useMusicPlayer((s) => s.problem);
  if (problem) return { text: problem, bad: true };
  return slow
    ? { text: `Getting this song…${percent ? ` ${percent}%` : ''}`, bad: false }
    : null;
}
