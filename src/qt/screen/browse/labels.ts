// Words for the browse filters, shared by the toolbar and the filter sheet.
import { t, tc } from '../../lib/i18n.ts';
import type { CatalogKind, LengthFilter, ProgressFilter } from '../../lib/subscreen/utils/catalogBrowse';

export interface GenreChoice {
  id: number;
  /** As it is shown. */
  name: string;
  count: number;
  exact: boolean;
}

/** "Comedy (12)", or "(~12)" for a movie count that is still an estimate (short videos not read yet). */
export const genreLabel = (g: GenreChoice, kind: CatalogKind) => (g.count ? `${g.name} (${kind === 'movies' && !g.exact ? '~' : ''}${g.count})` : g.name);

/** As many "+ Comedy" as follow the chosen genres; the filters list the others too. */
export const ALONG_MAX = 6;

export function lengthText(kind: CatalogKind, v: LengthFilter): string {
  if (v === 'any') return kind === 'movies' ? t('Any length') : tc('episodes', 'Any count');
  if (kind === 'movies') return v === 'short' ? t('Under 90 min') : v === 'medium' ? t('90–150 min') : t('Over 150 min');
  return v === 'short' ? t('1–6 episodes') : v === 'medium' ? t('7–16 episodes') : t('17+ episodes');
}

export function progressText(v: ProgressFilter): string {
  return v === 'continue' ? t('Continue watching') : v === 'unseen' ? tc('titles', 'Not started') : v === 'watched' ? tc('titles', 'Finished') : t('Any progress');
}

