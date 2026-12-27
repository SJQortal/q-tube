import { useEffect, useLayoutEffect, useState } from 'react';
import { keepList, listFor, useVideoList } from '../../lib/music/videoList';
import { cameBack } from '../../lib/router';

/** The address of the video's page that is shown. */
let shownAt = '';
/**
 * That page is being left: it is there until the transition to the next one, and the list there is
 * now may be the next one's (a video opened from a row under this one).
 */
export const isLeaving = (): boolean => location.pathname !== shownAt;

/** The list that the open video plays in (`listed`: there is one), also after Back and a reload. */
export function useListOf(here: string): {
  keys: readonly string[];
  listed: boolean;
} {
  const [back] = useState(cameBack);
  // Before the page looks for a list of its own.
  useLayoutEffect(() => {
    shownAt = location.pathname;
    listFor(here, back);
  }, [here, back]);
  const keys = useVideoList((s) => s.keys);
  const id = useVideoList((s) => s.id);
  useEffect(() => keepList(here), [here, keys, id]);
  return { keys, listed: keys.includes(here) };
}
