import { useQuery } from '@tanstack/react-query';
import { t, tc, tn } from '../../lib/i18n.ts';
import { CATEGORY_SERIES } from '../../lib/subscreen';
import { creditRoleLabel } from '../../lib/subscreen/utils/credits';
import { formatDuration } from '../../lib/subscreen/utils/media';
import { filmPoster, type Film } from './personLoad';

/** The address of a film's poster; asked for once its listing was read and the card is near the screen. */
export function useFilmPoster(film: Film | null | undefined, enabled = true) {
  return useQuery({ queryKey: ['scr', 'filmPoster', film?.key ?? ''], queryFn: () => filmPoster(film!), enabled: Boolean(film) && film!.state === 'read' && enabled, staleTime: Infinity, gcTime: 30 * 60_000, retry: 1 });
}

/** "1h 39m" or "2 seasons · 16 episodes" (`short`, for a narrow card: "2 seasons"). */
export function filmLength(f: Film, short = false): string {
  if (f.category !== CATEGORY_SERIES) return formatDuration(f.duration);
  const episodes = f.episodes ? tn(f.episodes, '{n} episode', '{n} episodes') : '';
  if (!f.seasons || f.seasons < 2) return episodes;
  const seasons = tn(f.seasons, '{n} season', '{n} seasons');
  return short ? seasons : `${seasons} · ${episodes}`;
}

/** "Director · as Jack": what they did for this title. */
export function partIn(f: Film): string {
  const crew = f.roles.filter((r) => r !== 'actor').map(creditRoleLabel);
  const acted = f.roles.includes('actor') ? (f.character ? t('as {character}', { character: f.character }) : tc('film', 'Actor')) : '';
  return [crew.join(', '), acted].filter(Boolean).join(' · ');
}
