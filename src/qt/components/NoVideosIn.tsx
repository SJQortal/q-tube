import { Search, Tv } from 'lucide-react';
import { genreName, genreNameEn, genreNames, isNew } from '../lib/genres';
import { t } from '../lib/i18n.ts';
import { navigate } from '../lib/router';
import { Button, EmptyState } from './ui';

/** Nothing to show in these categories. One that is new has none from before: its name finds them. */
export function NoVideosIn({
  cats,
  subs,
  alone,
}: {
  cats: readonly number[];
  subs?: boolean;
  /** The page has no categories to pick from. */
  alone?: boolean;
}) {
  if (cats.length > 1)
    return (
      <EmptyState
        icon={<Tv />}
        title={
          subs
            ? t('No videos from your subscriptions are all of these')
            : t('No videos are all of these')
        }
      >
        {alone
          ? `${genreNames(cats)}.`
          : t('{categories}. Take one off to see more.', {
              categories: genreNames(cats),
            })}
      </EmptyState>
    );
  const category = cats.length ? genreName(cats[0]) : '';
  if (!category || !isNew(cats[0]))
    return (
      <EmptyState
        icon={<Tv />}
        title={
          !category
            ? t('No videos found')
            : subs
              ? t('Nothing in {category} from your subscriptions', { category })
              : t('Nothing in {category}', { category })
        }
      >
        {category && !alone && t('Try another category.')}
      </EmptyState>
    );
  // What most titles would say, whatever the language here.
  const words = genreNameEn(cats[0]);
  return (
    <EmptyState
      icon={<Tv />}
      title={
        subs
          ? t('Nothing in {category} from your subscriptions yet', { category })
          : t('Nothing in {category} yet', { category })
      }
      action={
        <Button
          icon={<Search />}
          onClick={() =>
            navigate(
              `/search?${new URLSearchParams({ q: words.toLowerCase() })}`
            )
          }
        >
          {t('Search for {words}', { words })}
        </Button>
      }
    >
      {t('This category is new. Older videos about it are in others.')}
    </EmptyState>
  );
}
