// The words of a search, and which channels they name. Pure: no node, no storage, no React
// (scripts/test-search-names.mjs tests it).

/** Lowercase without accents. */
export const norm = (s: string): string =>
  s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
/** The words of a text: letters and digits only, so `%`, `_`, `*`, `:` and quotes never reach the node. */
export const tokens = (s: string): string[] =>
  norm(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** A name or text with everything but letters and digits removed. */
export const joinedName = (s: string): string =>
  norm(s).replace(/[^\p{L}\p{N}]+/gu, '');

export interface NamedChannel {
  name: string;
  /** Subscribed to or followed. */
  subscribed: boolean;
  /** One of your names, or one that something in the history or a saved list is from. */
  known: boolean;
  /** When its newest video came, as far as it was seen; 0: not known. */
  latest: number;
}

/** How well the words name it: 0 is the name itself, -1 not at all. `typed`: all of them in one, "the" and "of" too. */
function fit(c: NamedChannel, words: string[], typed: string): number {
  const name = joinedName(c.name);
  if (name === typed) return 0;
  const parts = tokens(c.name);
  const starts = name.startsWith(typed);
  if (starts || words.every((w) => parts.some((p) => p.startsWith(w))))
    return c.subscribed ? 1 : starts ? 2 : 3;
  // In the middle of a word only from three letters on: two are in far too many names.
  return words.every((w) => w.length >= 3 && name.includes(w)) || (typed.length >= 3 && name.includes(typed)) ? 4 : -1;
}

/** Those the words name, the best first: then the ones you know, then whoever published last. */
export function channelsNamed(list: Iterable<NamedChannel>, words: string[], typed = words.join('')): NamedChannel[] {
  if (!words.length) return [];
  return [...list]
    .map((c) => ({ c, at: fit(c, words, typed) }))
    .filter((x) => x.at >= 0)
    .sort(
      (a, b) =>
        a.at - b.at ||
        Number(b.c.subscribed) - Number(a.c.subscribed) ||
        Number(b.c.known) - Number(a.c.known) ||
        b.c.latest - a.c.latest ||
        a.c.name.length - b.c.name.length
    )
    .map((x) => x.c);
}

/**
 * Whether the names that have `word` in them are among those already found: for the same word, or
 * for a part of it when that search found all there are.
 */
export const namesCovered = (looks: Iterable<readonly [word: string, full: boolean]>, word: string): boolean => {
  for (const [w, full] of looks) if (w === word || (!full && word.includes(w))) return true;
  return false;
};
