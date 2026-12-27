// An episode's code and a title as they are shown. What is published, stored or compared is the same
// in every language: the codes of formatEpisodeCode (lib/subscreen/utils/seriesGroup.ts), and
// 'Untitled' for a title that has none.
import { t } from './i18n.ts';
import type { EpisodeKind } from './subscreen/utils/seriesGroup';

const two = (n: number) => String(n).padStart(2, '0');

/** "S01E02", "E02", "Chapter 3" or "Part 3" in the language on screen; '' without a number. */
export function shownEpisodeCode(season?: number, episode?: number, kind?: EpisodeKind): string {
  if (episode == null) return '';
  if (season != null) return `S${two(season)}E${two(episode)}`;
  if (kind === 'chapter') return t('Chapter {n}', { n: episode });
  if (kind === 'part') return t('Part {n}', { n: episode });
  return `E${two(episode)}`;
}

/** A movie's or series' title, or "Untitled" in the language on screen. */
export const shownTitle = (title: string): string => (title === 'Untitled' ? t('Untitled') : title);

/**
 * The first of these names of an episode that is one; '' for none. A series that lists none has a
 * piece of the episode's id in its place ("episode-01_a1B2c3_metadata").
 */
export const firstName = (identifier: string | undefined, ...names: (string | undefined)[]): string =>
  names.map((n) => n?.trim() ?? '').find((n) => n && !(n.includes('_') && !/\s/.test(n) && identifier?.includes(n))) ?? '';
