import { useSongPlaces } from '../../lib/music/kept';
import { useMusicTime } from '../../lib/music/player';
import { watchedShare } from '../../lib/watched.ts';

/** How far a song is: the one in the player as it plays, a long one where it was left. */
export function useSongShare(
  key: string,
  inPlayer: boolean,
  on = true
): number | null {
  const now = useMusicTime((s) =>
    on && inPlayer ? watchedShare(s.time, s.duration) : null
  );
  const left = useSongPlaces((s) => {
    const p = !on || inPlayer ? null : s.places[key];
    return p ? watchedShare(p.time, p.duration) : null;
  });
  return now ?? left;
}
