// Copied from Subscreen src/utils/rating.ts @ ee4455e (formatting helpers only); keep in step with it.
// Imports nothing but the texts and numbers on purpose: static UI (chips, stars) reads these without
// pulling rating.ts → qdn.ts.
import { num } from '../../format.ts';
import { tc } from '../../i18n.ts';

type Summary = { average: number; count: number; userScore?: number };

export const RATING_MAX = 10;
export const RATING_GOLD = '#E4C25A';
export const RATING_GOLD_FILL = '#C9A227';

/** By score. Read each time it is shown: the words are those of the language in use. */
export const RATING_WORDS: Readonly<Record<number, string>> = {
  0: '',
  get 1() {
    return tc('rating', 'Awful');
  },
  get 2() {
    return tc('rating', 'Terrible');
  },
  get 3() {
    return tc('rating', 'Bad');
  },
  get 4() {
    return tc('rating', 'Weak');
  },
  get 5() {
    return tc('rating', 'Mixed');
  },
  get 6() {
    return tc('rating', 'Good');
  },
  get 7() {
    return tc('rating', 'Great');
  },
  get 8() {
    return tc('rating', 'Excellent');
  },
  get 9() {
    return tc('rating', 'Outstanding');
  },
  get 10() {
    return tc('rating', 'Masterpiece');
  },
};

/** "7.4", or "8" for a whole number. */
export function formatAverage(average: number) {
  return num(Math.round(average * 10) / 10);
}

/** The summary after the viewer's score changes to `score` (0 removes it). */
export function applyScore(before: Summary, score: number): Summary {
  const had = before.userScore ?? 0;
  const count = Math.max(0, before.count - (had ? 1 : 0) + (score ? 1 : 0));
  const sum = before.average * before.count - had + score;
  return {
    average: count ? Math.min(RATING_MAX, Math.max(0, sum / count)) : 0,
    count,
    userScore: score || undefined,
  };
}
