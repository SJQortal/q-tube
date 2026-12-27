// Whether a podcast is one, an interview, or both: one of three, as chips.
import { GENRES_MAX, INTERVIEW, PODCAST } from '../lib/genres';
import { t, tc } from '../lib/i18n.ts';
import { CategoryIcon } from './CategoryIcon';
import '../styles/genres.css';

const FORMS = [
  { label: () => t('Podcast'), ids: [PODCAST] },
  { label: () => t('Interview'), ids: [INTERVIEW] },
  {
    label: () => tc('podcast and interview', 'Both'),
    ids: [PODCAST, INTERVIEW],
  },
];

export function TalkChoice({
  value,
  topics,
  onChange,
  disabled,
}: {
  value: readonly number[];
  /** How many topics it has. */
  topics: number;
  onChange: (next: number[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="talk-choice" role="group" aria-label={t('What it is')}>
      {FORMS.map(({ label, ids }) => {
        const on =
          ids.length === value.length && ids.every((id) => value.includes(id));
        // The two take the place of a topic.
        const full = topics + ids.length > GENRES_MAX;
        return (
          <button
            key={ids.join()}
            type="button"
            className="chip"
            aria-pressed={on}
            data-tip={full ? t('Take a topic off first') : undefined}
            disabled={disabled || full}
            onClick={() => !on && onChange(ids)}
          >
            {ids.length === 1 && <CategoryIcon id={ids[0]} />} {label()}
          </button>
        );
      })}
    </div>
  );
}
