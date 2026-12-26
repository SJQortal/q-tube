import { useEffect, useRef, useState, type RefObject } from 'react';
import { watchOnScreen } from '../../lib/onScreen';

/** Whether the element is on screen now: what it shows is asked for only then. */
export function useOnScreen<T extends Element>(): [
  RefObject<T | null>,
  boolean,
] {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(
    () => (ref.current ? watchOnScreen(ref.current, setOn) : undefined),
    []
  );
  return [ref, on];
}
