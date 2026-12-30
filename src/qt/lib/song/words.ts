// Words on a drawn picture: lines that are cut where a word ends, in any script. The page measures.

/** The first letter that says so is of a script that is read from right to left. */
export const isRtl = (text: string): boolean =>
  /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u.test(
    text
  );

/** Where a line may end: between words, and between the signs of scripts that have no spaces. */
function pieces(text: string, by: 'word' | 'grapheme'): string[] {
  if (typeof Intl.Segmenter === 'function')
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: by }).segment(text),
      (x) => x.segment
    );
  return by === 'word' ? text.split(/(?<=\s)/) : Array.from(text);
}

/** `text` in at most `most` lines no wider than `width`; what does not fit ends with "…". */
export function linesOf(
  text: string,
  width: number,
  most: number,
  measure: (line: string) => number
): string[] {
  const lines: string[] = [];
  let line = '';
  /** As much of it as fits, letter by letter, with an end that says there is more. */
  const cut = (s: string, end = '') => {
    let kept = '';
    for (const c of pieces(s, 'grapheme')) {
      if (measure(kept + c + end) > width) break;
      kept += c;
    }
    return kept.trimEnd() + end;
  };
  const words = pieces(text.trim(), 'word');
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    // A comma or a bracket stays with its word.
    while (words[i + 1] && /^[\p{Pe}\p{Pf}\p{Po}]+$/u.test(words[i + 1]))
      word += words[++i];
    if (measure((line + word).trimEnd()) <= width) {
      line += word;
      continue;
    }
    if (lines.length === most - 1)
      return [...lines, cut(line + word + words.slice(i + 1).join(''), '…')];
    if (line.trim()) lines.push(line.trimEnd());
    line = word.trimStart();
    // One word wider than the picture.
    while (measure(line) > width) {
      if (lines.length === most - 1)
        return [...lines, cut(line + words.slice(i + 1).join(''), '…')];
      const part = cut(line) || line.slice(0, 1);
      lines.push(part);
      line = line.slice(part.length);
    }
  }
  return line.trim() ? [...lines, line.trimEnd()] : lines;
}
