import { num } from '../format.ts';

/** "1 song", "3,564 songs". */
export const count = (n: number, what: string): string =>
  `${num(n)} ${what}${n === 1 ? '' : 's'}`;
