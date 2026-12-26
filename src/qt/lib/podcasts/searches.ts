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
/** What a description says of a podcast or an interview. */
const SIGNS = [
  `.${PODCAST}.`,
  `.${INTERVIEW}.`,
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

export const PODCAST_SEARCHES: readonly RowSearch[] = [
  { query: 'podcast', limit: ALL },
  { title: 'interview', limit: ALL },
  { keywords: SIGNS, limit: ALL },
  // "Some Show | Somebody: …", "Some Show #12", "Some Show Ep 12": the newest are enough to know a show.
  { title: ' | ', keywords: TALKS, limit: 1200 },
  { title: '#', keywords: TALKS, limit: 1000 },
  { title: ' ep ', keywords: TALKS, limit: 1000 },
];
