// What the node is asked for the podcasts and interviews: a few searches instead of all videos of
// Q-Tube. Pure, so it can be tested on its own.
import { INTERVIEW, PODCAST } from '../genres.ts';

/** What a search of the node takes (arbitrary/resources/search). */
export interface RowSearch {
  /** In a name, a title or a description. */
  query?: string;
  title?: string;
  /** Any of these in a description. */
  keywords?: string[];
  limit: number;
  [other: string]: string | number | string[] | undefined;
}

/** More than there are. */
const ALL = 5000;
/** The categories people talk in: in the others a number in a title is an episode of a series. */
const TALKS = [4, 5, 7, 9, 12, 13, 16, 20, 21, 22, 23, 26, 27, 28, 29].map(
  (id) => `category:${id};`
);
/** Filed as one of them. */
const FILED = [`.${PODCAST}.`, `.${INTERVIEW}.`];
/** What a description says of a podcast or an interview. */
const SIGNS = [
  ...FILED,
  'this episode',
  'my guest',
  'our guest',
  'special guest',
  'down with',
  'speaks with',
  'joins me',
  'joins us',
  'this conversation',
  'part of the conversation',
  'this interview',
  'full episode',
  'full show notes',
  'thank you for listening',
];

/** The first ones: they find all shows that go on, and are answered at once. */
export const PODCAST_SEARCHES: readonly RowSearch[] = [
  { query: 'podcast', limit: ALL },
  { title: 'interview', limit: ALL },
  { keywords: SIGNS, limit: ALL },
  // "Some Show | Somebody: …", "Some Show #12", "Some Show Ep 12": the newest are enough to know a show.
  { title: ' | ', keywords: TALKS, limit: 1200 },
  { title: '#', keywords: TALKS, limit: 800 },
  { title: ' ep ', keywords: TALKS, limit: 700 },
  { title: 'episode', keywords: TALKS, limit: 400 },
];
/** Later, one after the other: older ones in shows that write their numbers and names differently. */
export const MORE_SEARCHES: readonly RowSearch[] = [
  { title: 'ep.', keywords: TALKS, limit: ALL },
  {
    keywords: ['episode', 'interview', 'guest', 'joins', 'conversation'],
    limit: ALL,
  },
  { title: 'conversation', limit: ALL },
  { title: ' - ', keywords: TALKS, limit: ALL },
];
/** A video that is published again can be filed as one only now: these are few, and always asked for whole. */
export const FILED_SEARCH: RowSearch = { keywords: FILED, limit: ALL };

/** What a search looks at, as the node lists it. */
export interface SearchedRow {
  name: string;
  identifier: string;
  metadata?: { title?: string; description?: string };
}
/** Whether one of the searches finds it: what a search for other words finds goes by the same rules. */
export function isAskedFor({ name, identifier, metadata }: SearchedRow) {
  const title = metadata?.title?.toLowerCase() ?? '';
  const description = metadata?.description?.toLowerCase() ?? '';
  return [...PODCAST_SEARCHES, ...MORE_SEARCHES].some(
    (s) =>
      (!s.query ||
        [name.toLowerCase(), identifier.toLowerCase(), title, description].some(
          (text) => text.includes(s.query!)
        )) &&
      (!s.title || title.includes(s.title)) &&
      (!s.keywords || s.keywords.some((k) => description.includes(k)))
  );
}

/** So many of the ones with some words, the newest. */
const WITH_WORDS = 1000;
/** Searches that find the videos with all of these words: by the longest one, and by them as they stand. */
export function searchesFor(words: string): RowSearch[] {
  const all = words
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  const longest = [...all].sort((a, b) => b.length - a.length)[0] ?? '';
  if (longest.length < 3) return [];
  return [...new Set([longest, all.join(' ')])].map((query) => ({
    query,
    limit: WITH_WORDS,
  }));
}
