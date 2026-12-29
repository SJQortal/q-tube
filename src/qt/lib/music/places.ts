// Where long songs (a mix, an album in one piece, an audiobook) were left. Songs begin at their
// start wherever they are played; only Home's Continue listening and Music's Recently played go on
// from here. Pure, so it can be tested on its own (scripts/test-continue-listening.mjs); kept.ts
// keeps them on the device.
import { isWatchComplete } from '../watched.ts';

/** From this length on (s) a song keeps its place. */
export const LONG_SONG = 10 * 60;
/** The most that are kept; the oldest go first. */
export const PLACES_MAX = 40;
/** Less than this (s) is a look into it: the place it had stays. */
const PEEK = 10;

export interface SongPlace {
  time: number;
  duration: number;
}
/** By the song's key, the last heard last. */
export type SongPlaces = Readonly<Record<string, SongPlace>>;

/** `places` with this song at `time`; without it once it is finished. The same object when nothing changes. */
export function withPlace(
  places: SongPlaces,
  key: string,
  time: number,
  duration: number
): SongPlaces {
  if (!(duration >= LONG_SONG) || !(time > PEEK)) return places;
  const over = isWatchComplete(time, duration);
  if (over && !places[key]) return places;
  const rest = Object.entries(places).filter(([k]) => k !== key);
  if (!over) rest.push([key, { time: Math.floor(time), duration }]);
  return Object.fromEntries(rest.slice(-PLACES_MAX));
}

/** What was kept, as it was read back: only what is a place. */
export function cleanPlaces(raw: unknown): SongPlaces {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, Partial<SongPlace> | null>).flatMap(
      ([key, p]) => {
        const time = Number(p?.time);
        const duration = Number(p?.duration);
        return time > 0 && duration > time ? [[key, { time, duration }]] : [];
      }
    )
  );
}
