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
