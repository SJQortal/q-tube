// The same genres for every title the list shows, in one step that can be undone. Titles something is
// picked for keep that.
import { useState } from 'react';
import { genreName, type FiledKind } from '../../lib/genres';
import { t, tn } from '../../lib/i18n.ts';
import { keptOf, setPicks, type Kept } from '../../lib/olderGenres/kept';
import { jobOf, picksForAll } from '../../lib/olderGenres/picks';
import type { OlderTitle } from '../../lib/olderGenres/titles';
import { Button } from '../ui';
import { GenreChoice } from './GenreChoice';

type Picks = Record<string, readonly number[] | null>;

export function ForAll({
  name,
  kind,
  titles,
  kept,
  likely,
  hint,
  busy,
}: {
  name: string;
  /** What to pick from: `music` for the kinds of music. */
  kind: FiledKind;
  /** All that the list shows, further down too. */
  titles: readonly OlderTitle[];
  kept: Kept;
  likely: readonly number[];
  /** Until something is chosen. */
  hint?: string;
  /** What is picked is being published: that cannot be undone. */
  busy: boolean;
}) {
  const [genres, setGenres] = useState<number[]>([]);
  const [did, setDid] = useState<{
    text: string;
    before: Picks;
    after: Picks;
  } | null>(null);
  const free = titles.filter((one) => !jobOf(one, kept));
  const after = picksForAll(free, kept, genres);
  // Not those that have just these already.
  const more = free.filter(({ id }) => after[id]);

  const pick = () => {
    const before = Object.fromEntries(
      free.map(({ id }) => [id, kept.picks[id] ?? null])
    );
    void setPicks(name, after);
    setDid({
      text: tn(
        more.length,
        '{genres} picked for {n} title.',
        '{genres} picked for {n} titles.',
        { genres: genres.map(genreName).join(', ') }
      ),
      before,
      after,
    });
    setGenres([]);
  };
  // What was changed by hand since stays.
  const undo = () => {
    if (!did) return;
    const { picks } = keptOf(name);
    void setPicks(
      name,
      Object.fromEntries(
        Object.entries(did.before).filter(
          ([id]) => (picks[id] ?? null)?.join() === did.after[id]?.join()
        )
      )
    );
    setDid(null);
  };

  if (did)
    return (
      <div className="og-all" role="status">
        <span>{did.text}</span>
        <Button size="sm" disabled={busy} onClick={undo}>
          {t('Undo')}
        </Button>
      </div>
    );
  if (!free.length)
    return (
      <div className="og-all">
        <span>
          {tn(
            titles.length,
            'Something is picked for all {n} shown.',
            'Something is picked for all {n} shown.'
          )}
        </span>
      </div>
    );
  return (
    <div className="og-all">
      <span>
        {free.length === titles.length
          ? tn(free.length, 'For all {n} shown:', 'For all {n} shown:')
          : tn(
              free.length,
              'For the {n} without a pick:',
              'For the {n} without a pick:'
            )}
      </span>
      <GenreChoice
        kind={kind}
        likely={likely}
        value={genres}
        onChange={setGenres}
        what={tn(free.length, '{n} title', '{n} titles')}
      />
      {genres.length ? (
        <Button
          size="sm"
          variant="primary"
          disabled={!more.length}
          onClick={pick}
        >
          {more.length
            ? tn(more.length, 'Pick for {n} title', 'Pick for {n} titles')
            : t('All have it already')}
        </Button>
      ) : (
        hint && <small>{hint}</small>
      )}
    </div>
  );
}
