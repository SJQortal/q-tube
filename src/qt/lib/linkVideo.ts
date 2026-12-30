// A video file that is on QDN already, from any app and under any name: which one a pasted link is
// of, and which rows of the node's list can be linked. A listing of it is made in publishVideo.ts
// (buildLinked). Pure, so it can be tested on its own (scripts/test-link-video.mjs).
import type { LinkedFile } from './publishVideo';

/** What a link says of a video file: its publisher and its identifier. */
export interface FileRef {
  name: string;
  identifier: string;
}

/** What a link says of a video on Q-Tube: its publisher and its listing, which names its file. */
export interface ListingRef {
  name: string;
  listing: string;
}

export interface FileRow {
  service: string;
  name: string;
  identifier?: string;
  size?: number;
  created?: number;
  metadata?: { title?: string; mimeType?: string };
}

/** A deleted file is a placeholder of a few bytes. */
const LEAST = 64;
const VIDEO_BASE = 'qtube_vid_';

const read = (part: string): string => {
  try {
    return decodeURIComponent(part).trim();
  } catch {
    return '';
  }
};

/**
 * What a link is of: a file (`qortal://VIDEO/<name>/<identifier>`, or the node's own address of it,
 * `…/arbitrary/VIDEO/<name>/<identifier>`) or a video of this app (`…/video/<name>/<listing>`).
 * Null for words to search for.
 */
export function fileOfLink(text: string): FileRef | ListingRef | null {
  const link = text.trim().replace(/[?#].*$/, '');
  if (!/^(?:qortal|https?):\/\//i.test(link) && !/^\/?(?:arbitrary\/)?VIDEO\//.test(link)) return null;
  const file = /(?:^|\/)VIDEO\/([^/]+)\/([^/]+)\/?$/.exec(link);
  const found = file ?? /\/video\/([^/]+)\/([^/]+_metadata)(?:\/|$)/.exec(link);
  if (!found) return null;
  const name = read(found[1]);
  const id = read(found[2]);
  if (!name || !id) return null;
  return file ? { name, identifier: id } : { name, listing: id };
}

/** Text that is meant as a link (one to a page without a video, too): not words to search for. */
export const looksLikeLink = (text: string): boolean => /^(?:qortal|https?):\/\//i.test(text.trim());

/** The listing that the file of a video of Q-Tube was published with. */
export const listingOfFile = (identifier: string): string | null =>
  identifier.startsWith(VIDEO_BASE) && !identifier.endsWith('_metadata') ? `${identifier}_metadata` : null;

/** What a row is called: its title, else its identifier. */
export const titleOfFile = (row: FileRow): string => row.metadata?.title?.trim() || row.identifier || '';

/**
 * The rows that can be linked, each file once: not the deleted ones, nor those of hidden names. The
 * files of `own` first, and of those the ones that no listing in `listed` is of.
 */
export function filesToLink<T extends FileRow>(
  rows: readonly T[],
  {
    own,
    hidden = () => false,
    listed = new Set<string>(),
  }: { own?: string | null; hidden?: (name: string) => boolean; listed?: ReadonlySet<string> } = {}
): (T & FileRef)[] {
  const seen = new Set<string>();
  const me = own?.toLowerCase();
  const rank = (r: T & FileRef) => {
    if (r.name.toLowerCase() !== me) return 2;
    const listing = listingOfFile(r.identifier);
    return listing && listed.has(listing) ? 1 : 0;
  };
  return rows
    .filter((r): r is T & FileRef => {
      const key = `${r.name.toLowerCase()}/${r.identifier}`;
      if (r.service !== 'VIDEO' || !r.identifier || (r.size ?? 0) <= LEAST || hidden(r.name) || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((r, i) => ({ r, i, rank: rank(r) }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.r);
}

/** What the listing says of the file. */
export const linkedFile = (row: FileRow & FileRef): LinkedFile => ({
  name: row.name,
  identifier: row.identifier,
  size: row.size ?? 0,
  type: /^video\/[\w.+-]+$/i.test(row.metadata?.mimeType ?? '') ? row.metadata!.mimeType!.toLowerCase() : '',
});
