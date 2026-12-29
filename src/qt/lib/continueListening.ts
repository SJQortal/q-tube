// Home's Continue listening: the episodes of podcasts that were begun and the songs played last, as
// one list, the last heard first. Pure (no page, no storage), so it can be tested on its own
// (scripts/test-continue-listening.mjs); components/useListening.ts reads what is kept.
import { genresOf, INTERVIEW, PODCAST, type Filed } from './genres.ts';
import { isSubwireEpisode } from './sources/subwire.ts';
import { isDismissed, type Dismissed } from './watched.ts';

/**
 * Heard rather than watched: it was opened in Podcasts, or it is published as a podcast or an
 * interview. Home has it under Continue listening then, and not under Continue watching.
 */
export function isListened(
  h: Filed & { metadataId: string; podcast?: boolean }
): boolean {
  if (h.podcast || isSubwireEpisode(h.metadataId)) return true;
  const ids = genresOf(h);
  return ids.includes(PODCAST) || ids.includes(INTERVIEW);
}

/** When a song was played last; 0 for one kept before that was noted. */
export const playedAt = (s: { played?: number }): number =>
  typeof s.played === 'number' && Number.isFinite(s.played) ? s.played : 0;

export type Listening<E, S> =
  | { kind: 'episode'; at: number; episode: E }
  | { kind: 'song'; at: number; song: S };

/**
 * Both lists (each with its last heard first) as one, without the songs that were taken off it and
 * not played since. At most `max`: an evening of songs does not push the episodes out, nor they the
 * songs, so each has half of the places, and what the other leaves free.
 */
export function listenedTo<
  E extends { watchedAt: number },
  S extends { key: string; played?: number },
>(
  episodes: readonly E[],
  songs: readonly S[],
  dismissed: Dismissed,
  max = Infinity
): Listening<E, S>[] {
  const shown = songs.filter(
    (s) => !isDismissed(dismissed, s.key, playedAt(s))
  );
  const half = Math.ceil(max / 2);
  const some = episodes.slice(0, Math.max(half, max - shown.length));
  return [
    ...some.map((episode) => ({
      kind: 'episode' as const,
      at: episode.watchedAt,
      episode,
    })),
    ...shown.slice(0, max - some.length).map((song) => ({
      kind: 'song' as const,
      at: playedAt(song),
      song,
    })),
  ].sort((a, b) => b.at - a.at);
}
