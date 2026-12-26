// The kinds of music as categories of videos (../genres.ts): what the owner of a music video picked
// for it. Pure, so it can be tested on its own.
import { exactGenres, type Filed } from '../genres.ts';
import type { MusicGenre } from './genres.ts';
import { musicVideosPath } from './paths.ts';

/** The category of videos for each kind of music. They are published: they stay as they are. */
const IDS: Readonly<Record<MusicGenre, number>> = {
  pop: 301,
  rock: 302,
  metal: 303,
  punk: 304,
  alternative: 305,
  electronic: 306,
  house: 307,
  techno: 308,
  trance: 309,
  ambient: 310,
  hiphop: 311,
  rnb: 312,
  funk: 313,
  jazz: 314,
  blues: 315,
  classical: 316,
  country: 317,
  folk: 318,
  reggae: 319,
  latin: 320,
  world: 321,
  christian: 322,
  meditation: 323,
  soundtrack: 324,
  other: 399,
};
const SLUGS = new Map(
  Object.entries(IDS).map(([genre, id]) => [id, genre as MusicGenre])
);

export const videoGenreOf = (genre: MusicGenre): number => IDS[genre];
export const musicGenreOf = (id: number): MusicGenre | null =>
  SLUGS.get(id) ?? null;

/** The kinds of music a video's owner picked, the main one first; null when they picked none. */
export function musicFiled(v: Filed): MusicGenre[] | null {
  const kinds = (exactGenres(v) ?? []).flatMap((id) => musicGenreOf(id) ?? []);
  return kinds.length ? kinds : null;
}

/** Where a category of videos leads: a kind of music to the music videos of that kind. */
export function categoryPath(id: number): string {
  const genre = musicGenreOf(id);
  return genre ? musicVideosPath(genre) : `/?cat=${id}`;
}
