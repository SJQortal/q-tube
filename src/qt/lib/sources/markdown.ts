// Markdown that somebody else wrote, as plain text: the app shows it with its own text component,
// which finds the links in it, and never as HTML. Pure, so it can be tested on its own.

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  nbsp: ' ',
};
/** Longer than what people write. (Each search below has an end, too: a sign without its other half takes no time.) */
const LONGEST = 40_000;
const LINK = /\b(?:https?|qortal):\/\/[^\s<>"`*]+/gi;
/** Stands for a link while the signs around it are read: an address can have the same ones. */
const HELD = /\uE000(\d+)\uE001/g;

export function plainMarkdown(text: string): string {
  const links: string[] = [];
  const hold = (link: string) => `\uE000${links.push(link) - 1}\uE001`;
  return (
    text
      .slice(0, LONGEST)
      .replace(/[\uE000\uE001]/g, '')
      .replace(/\r\n?/g, '\n')
      // A picture: what it shows. A link: its words, then where it leads.
      .replace(/!\[([^[\]\n]{0,300})\]\([^()\n]{0,2000}\)/g, '$1')
      .replace(
        /\[([^[\]\n]{1,300})\]\( ?<?((?:https?|qortal):\/\/[^\s<>()]{1,2000}(?:\([^\s<>()]{0,300}\))?)>?(?: {1,3}["'][^"'\n]{0,300}["'])? ?\)/gi,
        (_, words: string, link: string) =>
          words.trim() === link ? hold(link) : `${words} ${hold(link)}`
      )
      .replace(
        /\[([^[\]\n]{1,300})\]\([^()\n]{0,2000}(?:\([^()\n]{0,300}\)[^()\n]{0,300})?\)/g,
        '$1'
      )
      .replace(
        /<((?:https?|qortal):\/\/[^\s<>]{1,2000})>/gi,
        (_, link: string) => hold(link)
      )
      .replace(LINK, hold)
      // HTML
      .replace(/<!--[^<]{0,2000}-->/g, '')
      .replace(/<(script|style)\b[^<]{0,2000}<\/\1\s{0,3}>/gi, '')
      .replace(/<br ?\/?>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
      .replace(/<\/?[a-z][^<>]{0,2000}>/gi, '')
      // Lines
      .replace(/^[ \t]{0,9}(?:`{3,9}|~{3,9}).*$/gm, '')
      .replace(/^[ \t]{0,9}([-*_])(?:[ \t]{0,3}\1){2,99}[ \t]*$/gm, '')
      .replace(/^(?:[ \t]{0,9}>){1,9}[ \t]?/gm, '')
      .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
      .replace(/^([ \t]{0,20})[-*+][ \t]+/gm, '$1• ')
      .replace(/\\$/gm, '')
      // Words
      .replace(/\\([\\`*_{}[\]()#+\-.!~>|])/g, (_, sign: string) => hold(sign))
      .replace(/(\*\*|__|~~)(?=\S)((?:(?!\1)[\s\S]){1,1000})\1/g, '$2')
      .replace(
        /(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*\n]{0,500}[^\s*])\*(?![\p{L}\p{N}*])/gu,
        '$1'
      )
      .replace(
        /(?<![\p{L}\p{N}_])_(?=[^\s_])([^_\n]{0,500}[^\s_])_(?![\p{L}\p{N}_])/gu,
        '$1'
      )
      .replace(/(`{1,3})([^`\n]{1,500})\1/g, '$2')
      .replace(/&(#?\w{2,8});/g, (all, name: string) => ENTITIES[name] ?? all)
      .replace(HELD, (_, n: string) => links[Number(n)] ?? '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}
