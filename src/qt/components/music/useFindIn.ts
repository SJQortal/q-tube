import { useSearchText } from '../podcasts/useSearchText';

/** The words in the search field (FindIn.tsx) of the list at `path`; Back finds them there again. */
export const useFindIn = (path: string) => useSearchText(path, '');
