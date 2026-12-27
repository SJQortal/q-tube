// The genres of a movie or series, or the categories of a video (the kinds of music of a music video,
// the topics of a podcast), in a form: the chosen ones as chips, and a list to pick from (a popover on
// computers, a sheet from the bottom on phones, or in place).
import clsx from 'clsx';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  chosenGenres,
  filedKind,
  filedWith,
  GENRE_WORDS,
  genreName,
  GENRES_MAX,
  genreTags,
  MOVIES,
  MUSIC,
  oldChoice,
  pickedGenres,
  SERIES,
  shownGenre,
  talkOf,
  type Filed,
  type FiledKind,
} from '../lib/genres';
import { msg, t, tc, tr } from '../lib/i18n.ts';
import { CategoryIcon } from './CategoryIcon';
import { GenrePicker } from './GenrePicker';
import { GenrePopup } from './GenrePopup';
import { KindChoice } from './KindChoice';
import { TalkChoice } from './TalkChoice';
import { useKindChange } from './useKindChange';
import '../styles/names.css';

/** What stands before the genres of one that may be a video as well. */
const KIND_NAMES: Partial<Record<FiledKind, { name: string; icon: number }>> = {
  movie: { name: msg('Movie'), icon: MOVIES },
  series: { name: msg('TV Series ## one series'), icon: SERIES },
  music: { name: msg('Music'), icon: MUSIC },
};

export function GenreField({
  id,
  value,
  onChange,
  kind = filedKind(value),
  kinds,
  onKind,
  startOpen,
  required,
  invalid,
  describedBy,
  disabled,
  inPlace,
}: {
  id?: string;
  value: Filed;
  onChange: (next: Filed) => void;
  /** What the form around it publishes, when it is the form that says so. */
  kind?: FiledKind;
  /** It may be a movie, a series, music or a podcast as well as a video: the list lets you say which. */
  kinds?: boolean;
  /** The form around it changes with the kind. `by`: the category it was chosen by. */
  onKind?: (kind: FiledKind, by?: number) => void;
  /** The list is open from the start: the kind was chosen in it, in the form before this one. */
  startOpen?: boolean;
  required?: boolean;
  /** Not filled in right; `describedBy` is the message about it. */
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  /** The list opens in the form itself, under the field. */
  inPlace?: boolean;
}) {
  const own = useId();
  const [open, setOpen] = useState<'popup' | 'place' | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const picks = chosenGenres(value, kind);
  // Published before with one genre for two ideas, or one that is no genre now.
  const old = pickedGenres(value).length ? [] : genreTags(value);
  const choice = oldChoice(value);
  const words = GENRE_WORDS[kind];
  const talk = kind === 'podcast' ? talkOf(value) : [];
  const max = GENRES_MAX - talk.length;
  const set = (genres: number[]) => onChange(filedWith(value, kind, genres));
  const inForm = useKindChange(kind, value, onChange);
  const toKind = onKind ?? (kinds ? inForm : undefined);
  const close = (refocus = true) => {
    setOpen(null);
    if (refocus) trigger.current?.focus({ preventScroll: true });
  };
  const empty = !picks.length && !old.length;
  useEffect(() => {
    if (!startOpen) return;
    // Once the form around it stands and has taken the focus.
    const timer = setTimeout(() => {
      trigger.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      setOpen('popup');
    }, 60);
    return () => clearTimeout(timer);
  }, [startOpen]);

  const picker = (focus: boolean) => (
    <>
      {toKind && <KindChoice value={kind} onChange={(k) => toKind(k)} />}
      <GenrePicker
        key={kind}
        kind={kind}
        value={picks}
        onChange={set}
        ranked
        max={max}
        onKind={toKind}
        focus={focus}
      />
    </>
  );

  const named = kinds && KIND_NAMES[kind];
  return (
    <>
      <div
        className={clsx(
          'genre-field',
          invalid && 'invalid',
          disabled && 'disabled'
        )}
      >
        {named && (
          <span className="genre-kind">
            <CategoryIcon id={named.icon} /> {tr(named.name)}
          </span>
        )}
        {picks.map((g, i) => (
          <span key={g} className="genre-pick">
            {i > 0 && !disabled ? (
              <button
                type="button"
                className="genre-first"
                data-tip={t('Make it the main one')}
                onClick={() => set([g, ...picks.filter((x) => x !== g)])}
              >
                <CategoryIcon id={g} /> {genreName(g)}
              </button>
            ) : (
              <span className="genre-first">
                <CategoryIcon id={g} /> {genreName(g)}
              </span>
            )}
            <button
              type="button"
              className="genre-off"
              aria-label={t('Take {genre} off', { genre: genreName(g) })}
              disabled={disabled}
              onClick={() => set(picks.filter((x) => x !== g))}
            >
              <X aria-hidden="true" />
            </button>
          </span>
        ))}
        {old.map((g) => (
          <span key={g.id} className="genre-pick old">
            <span className="genre-first">{g.name}</span>
          </span>
        ))}
        <button
          ref={trigger}
          id={id}
          type="button"
          className={clsx('genre-add', empty && 'genre-choose')}
          aria-haspopup={inPlace ? undefined : 'dialog'}
          aria-expanded={Boolean(open)}
          aria-required={required}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          data-pub-invalid={invalid ? 'true' : undefined}
          disabled={disabled}
          onClick={() =>
            open ? close() : setOpen(inPlace ? 'place' : 'popup')
          }
        >
          {empty ? (
            <>
              <span className="grow truncate">{words.choose}</span>
              <ChevronDown aria-hidden="true" />
            </>
          ) : picks.length < max ? (
            <>
              <Plus aria-hidden="true" /> {old.length ? t('Choose') : t('Add')}
            </>
          ) : (
            tc('verb', 'Change')
          )}
        </button>
      </div>
      {kinds && kind === 'podcast' && (
        <TalkChoice
          value={talk}
          topics={picks.length}
          onChange={(forms) => onChange(filedWith(value, kind, picks, forms))}
          disabled={disabled}
        />
      )}
      {choice && !disabled && (
        <div
          className="genre-choice"
          role="group"
          aria-labelledby={`${own}-old`}
        >
          <span id={`${own}-old`}>{words.isTwo(shownGenre(choice.name))}</span>
          {choice.now.map((g) => (
            <button
              key={g}
              type="button"
              className="chip"
              onClick={() => set([g])}
            >
              <CategoryIcon id={g} /> {genreName(g)}
            </button>
          ))}
        </div>
      )}
      {open === 'place' && <div className="genre-place">{picker(true)}</div>}
      {open === 'popup' && (
        <GenrePopup anchor={trigger} title={words.title} onClose={close}>
          {picker}
        </GenrePopup>
      )}
    </>
  );
}
