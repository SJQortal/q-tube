// The addresses of Podcasts. Everything is in the path: Qortal Hub keeps only that, so its reload,
// Copy link and Back would lose a query. Pure, so it can be tested on its own.
import { isVideoCategory } from '../genres.ts';
import { partKeyOf } from './episodes.ts';

/** What the page of all episodes shows: a topic (its category), the interviews, or all. */
export type PodcastTopic = number | 'interviews';

export type PodcastPage =
  | { page: 'home' }
  | { page: 'all'; topic?: PodcastTopic; query?: string }
  | { page: 'shows'; query?: string }
  /** `part`: which of the channel's shows (partKeyOf); '' for a channel that is one. */
  | { page: 'show'; channel: string; part: string }
  | { page: 'video'; name: string; identifier: string };

const enc = encodeURIComponent;
/** A part the browser or the node would read as more than one, or as a step up, goes as a space. */
const part = (text: string): string =>
  enc(/^\.{1,2}$/.test(text) ? ' ' : text.replace(/[/\\]/g, ' '));

export const PODCASTS_PATH = '/podcasts';
export const isPodcastPath = (path: string): boolean =>
  /^\/podcasts(\/|$)/.test(path);
/** The episodes of a topic (null: of all) that have these words. */
export function podcastsPath(topic: PodcastTopic | null, query = ''): string {
  const words = query.trim();
  if (!words) return `/podcasts/all${topic ? `/${topic}` : ''}`;
  return `/podcasts/all/${topic ?? 'all'}/${part(words)}`;
}
export const showsPath = (query = ''): string =>
  `/podcasts/shows${query.trim() ? `/${part(query.trim())}` : ''}`;
export const showPath = (show: { channel: string; part: string }): string =>
  `/podcasts/show/${enc(show.channel)}${show.part ? `/${part(show.part)}` : ''}`;
/** An episode in its display for podcasts. `/video/…` is the same video as any other. */
export const podcastVideoPath = (name: string, identifier: string): string =>
  `/podcasts/video/${enc(name)}/${enc(identifier)}`;

/** What a path of Podcasts shows; null when it is none of its pages. */
export function podcastPageOf(path: string): PodcastPage | null {
  if (!isPodcastPath(path)) return null;
  let p: string[];
  try {
    p = path.replace(/\/+$/, '').split('/').slice(2).map(decodeURIComponent);
  } catch {
    return null; // a stray % in the link
  }
  const [page, a, b] = p;
  const words = (text: string | undefined) => {
    const query = (text ?? '').trim().slice(0, 200);
    return query ? { query } : {};
  };
  if (p.length === 0) return { page: 'home' };
  if (page === 'all' && p.length <= 3) {
    if (!a || a === 'all') return { page, ...words(b) };
    if (a === 'interviews') return { page, topic: a, ...words(b) };
    const topic = /^\d{1,4}$/.test(a) ? Number(a) : NaN;
    return isVideoCategory(topic) ? { page, topic, ...words(b) } : null;
  }
  if (page === 'shows' && p.length <= 2) return { page, ...words(a) };
  if (page === 'show' && a && p.length <= 3)
    return { page, channel: a, part: partKeyOf(b ?? '') };
  if (page === 'video' && p.length === 3 && a && b)
    return { page, name: a, identifier: b };
  return null;
}
