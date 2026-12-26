import { useEffect, useLayoutEffect, useState } from 'react';
import { keepList, listFor, useVideoList } from '../../lib/music/videoList';
import { cameBack } from '../../lib/router';

/** The list that the open video plays in (`listed`: there is one), also after Back and a reload. */
export function useListOf(here: string): {
  keys: readonly string[];
  listed: boolean;
} {
  const [back] = useState(cameBack);
  // Before the page looks for a list of its own.
  useLayoutEffect(() => listFor(here, back), [here, back]);
  const keys = useVideoList((s) => s.keys);
  const id = useVideoList((s) => s.id);
  useEffect(() => keepList(here), [here, keys, id]);
  return { keys, listed: keys.includes(here) };
}
