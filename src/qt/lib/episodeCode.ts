// An episode's code as it is shown. What is published, stored or compared is made by
// formatEpisodeCode (lib/subscreen/utils/seriesGroup.ts) and is the same in every language.
import { t } from './i18n.ts';
import { formatEpisodeCode, type EpisodeKind } from './subscreen/utils/seriesGroup';

/** "S01E02", "E02", "Chapter 3" or "Part 3" in the language on screen; '' without a number. */
export function shownEpisodeCode(season?: number, episode?: number, kind?: EpisodeKind): string {
  if (season == null && episode != null) {
    if (kind === 'chapter') return t('Chapter {n}', { n: episode });
    if (kind === 'part') return t('Part {n}', { n: episode });
  }
  return formatEpisodeCode(season, episode, kind);
}
