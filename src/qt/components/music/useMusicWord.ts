import { useEffect, useState } from 'react';
import {
  useMusicPlayer,
  useMusicTime,
  useSongNow,
} from '../../lib/music/player';
import { songSrc } from '../../lib/music/song';
import { songFrom, songWait, type SongWait } from '../../lib/music/songWait';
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
    const t = window.setTimeout(() => setSlow(true), WAIT_MS);
    return () => {
      clearTimeout(t);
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
  const song = useSongNow();
  // A node that streams says how long it takes, any other how much of the song it has.
  const streams = useNodeStreams();
  const waits = slow && streams && song;
  // Both stand still while it waits.
  const at = useMusicTime((s) => (waits ? s.time : 0));
  const length = useMusicTime((s) => (waits ? s.duration : 0));
  const wait = useStartWait(waits ? songSrc(song) : null, songFrom(at, length));
  if (problem) return { text: problem, spoken: problem, bad: true };
  if (!slow) return null;
  if (streams) return { ...songWait(wait, heard), bad: false };
  const text = 'Getting this song…';
  return {
    text: `${text}${percent ? ` ${percent}%` : ''}`,
    spoken: text,
    bad: false,
  };
}
