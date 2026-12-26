import { useCallback, useEffect, useRef, useState } from 'react';

/** A mouse (or a pen that hovers) points at things here; a finger does not. */
export const canHover = (): boolean => Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);

/** How long the pointer stays on a card before its preview starts: crossing one starts nothing (ms). */
const DELAY = 350;

export interface Hover {
  /** Pointed at for a moment. */
  on: boolean;
  /** As if the pointer had left. */
  end(): void;
  /** For the element it is about. */
  props: { onMouseEnter(): void; onMouseLeave(): void };
}

/** Whether the pointer rests on an element. `allowed` is asked as it comes: no, and it counts for nothing. */
export function useHover(allowed: () => boolean): Hover {
  const [on, setOn] = useState(false);
  const delay = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(delay.current), []);
  const end = useCallback(() => {
    clearTimeout(delay.current);
    setOn(false);
  }, []);
  const onMouseEnter = () => {
    if (!allowed()) return;
    clearTimeout(delay.current);
    delay.current = window.setTimeout(() => setOn(true), DELAY);
  };
  return { on, end, props: { onMouseEnter, onMouseLeave: end } };
}
