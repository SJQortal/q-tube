// The small search field of one list of Music (the albums, an artist's songs, a playlist): what is
// typed leaves only what has those words, in the list's own order. It is there from a few entries on.
import { Search, SearchX } from 'lucide-react';
import { t } from '../../lib/i18n.ts';
import { musicSearchPath } from '../../lib/music/paths';
import { navigate } from '../../lib/router';
import { Button, EmptyState } from '../ui';
import { MusicSearch } from './MusicSearch';
import type { useFindIn } from './useFindIn';

/** A list shorter than this is seen at a glance. */
const FROM = 6;

export function FindIn({
  find: { text, change },
  of,
  placeholder,
  title,
}: {
  find: ReturnType<typeof useFindIn>;
  /** How many the whole list has. */
  of: number;
  placeholder: string;
  /** What is searched in, for screen readers. */
  title: string;
}) {
  if (of < FROM && !text) return null;
  return (
    <MusicSearch
      small
      text={text}
      onChange={change}
      placeholder={placeholder}
      label={t('Search in {title}', { title })}
    />
  );
}

/** How many are left of a list, in place of what its heading says of it. */
export const HowMany = ({ n, of }: { n: number; of: number }) => (
  <span role="status">{t('{n} of {max}', { n, max: of })}</span>
);

export function NothingHere({ words }: { words: string }) {
  return (
    <EmptyState
      icon={<SearchX />}
      title={t('Nothing here for “{words}”', { words })}
      action={
        <Button
          size="sm"
          icon={<Search />}
          onClick={() => navigate(musicSearchPath(words))}
        >
          {t('Search all of Music')}
        </Button>
      }
    />
  );
}
