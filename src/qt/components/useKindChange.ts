import { useRef } from 'react';
import type { Filed, FiledKind } from '../lib/genres';
import { changeFilings, type Filings } from './publish/kindChange';

/**
 * Makes a title another kind in the same form: what was picked for each kind is back when that one is
 * chosen again. `by`: the category it was chosen by (Interview, a kind of music).
 */
export function useKindChange(
  kind: FiledKind,
  value: Filed,
  onChange: (next: Filed) => void
): (to: FiledKind, by?: number) => void {
  const kept = useRef<Filings>({});
  return (to, by) => {
    if (to === kind) return;
    const before = { ...kept.current, [kind]: value };
    kept.current = changeFilings(before, kind, to, undefined, by);
    onChange(kept.current[to]!);
  };
}
