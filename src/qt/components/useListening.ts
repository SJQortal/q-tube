import { useMemo } from 'react';
import { useDismissed } from '../lib/continueDismissed';
import {
  isListened,
  listenedTo,
  type Listening,
} from '../lib/continueListening.ts';
import { useChecked, useKeep } from '../lib/gone';
import { useHiddenKeys } from '../lib/hidden';
import { dropHidden } from '../lib/hiddenNames.ts';
import { continueItems } from '../lib/homeSections';
import { useKept, type PlayedSong } from '../lib/music/kept';
import { isVideoSong, videoOfSong } from '../lib/music/videoSong';
import { useHistory } from '../lib/queries';

export type Episode = ReturnType<typeof continueItems>[number];
export type Heard = Listening<Episode, PlayedSong>;

/**
 * The episodes that were begun and the songs played last, not of channels you hid, nor those you
 * took off it: at most `max`. `loading`: there are some, and the first `check` of them are still
 * being asked about (deleted since?).
 */
export function useListening(
  check: number,
  max?: number
): { items: readonly Heard[]; loading: boolean; ready: boolean } {
  const { data: history, isLoading } = useHistory();
  const recent = useKept((s) => s.recent);
  const read = useKept((s) => s.ready);
  const dismissed = useDismissed();
  const hide = useHiddenKeys();
  const keep = useKeep();
  const items = useMemo(() => {
    const begun = continueItems(history, dismissed).filter(isListened);
    const songs = recent.filter(
      (s) => !isVideoSong(s) || keep(s.name, s.identifier)
    );
    return listenedTo(
      dropHidden(begun, hide, (v) => v.name),
      dropHidden(songs, hide, (s) => s.name),
      dismissed,
      max
    );
  }, [history, recent, dismissed, hide, keep, max]);
  const ready = read && !isLoading;
  // (Songs of the other apps have no listing that Q-Tube asks about: the player says when one is gone.)
  const videos = useMemo(
    () =>
      items.flatMap((x) =>
        x.kind === 'episode'
          ? [x.episode]
          : isVideoSong(x.song)
            ? [videoOfSong(x.song)]
            : []
      ),
    [items]
  );
  const checked = useChecked(ready ? videos : undefined, check);
  return { items, ready, loading: ready && items.length > 0 && !checked };
}
