import { useRef } from 'react';
import { filedBy, type Filed, type FiledKind } from '../lib/genres';
import { filedOn } from './publish/kindChange';

/**
 * Makes a title another kind in the same form: what was picked for each kind is back when that one is
 * chosen again. `by`: the category it was chosen by (Interview, a kind of music).
 */
export function useKindChange(
  kind: FiledKind,
  value: Filed,
  onChange: (next: Filed) => void
): (to: FiledKind, by?: number) => void {
  const kept = useRef<Partial<Record<FiledKind, Filed>>>({});
  return (to, by) => {
    if (to === kind) return;
    kept.current[kind] = value;
    const next = filedOn(to, value, kept.current[to]);
    onChange(by === undefined ? next : filedBy(next, by));
  };
}
