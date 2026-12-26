import { useDeferredValue, useEffect, useState } from 'react';
import { cameBack } from '../../lib/router';

/** What stood in the field of each page when it was left: Back finds it there again, and only Back. */
const left = new Map<string, string>();

/** The words in a page's search field. `query`: the ones in its address. */
export function useSearchText(path: string, query: string) {
  const [text, setText] = useState(() =>
    cameBack() ? (left.get(path) ?? query) : query
  );
  // Back, or a link to another search: its words are in the field.
  const [asked, setAsked] = useState(query);
  if (asked !== query) {
    setAsked(query);
    setText(query);
  }
  // (Also when nothing was typed: words of an earlier visit are gone then.)
  useEffect(() => {
    if (text === query) left.delete(path);
    else left.set(path, text);
  }, [path, query, text]);
  return {
    text,
    change: setText,
    /** The words go to a page of their own: Back shows this one as it was before them. */
    forget: () => left.delete(path),
    words: useDeferredValue(text.trim()),
  };
}
