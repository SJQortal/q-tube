// Every genre of a movie or series, or every category of a video (the kinds of music of a music video,
// the topics of a podcast), to pick several from: a search, then all of them as chips. Used by the
// publish forms (GenreField.tsx) and Home's list of all categories.
import { Search } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  findGenres,
  GENRE_WORDS,
  genreName,
  GENRES_MAX,
  genresFor,
  kindWith,
  MUSIC_VIDEO_GENRES,
  VIDEO_GROUPS,
  type FiledKind,
  type Genre,
} from '../lib/genres';
import { CategoryIcon } from './CategoryIcon';
import '../styles/genres.css';

export function GenrePicker({
  kind,
  value,
  onChange,
  ranked,
  max = GENRES_MAX,
  onKind,
  focus,
  children,
}: {
  kind: FiledKind;
  value: readonly number[];
  onChange: (next: number[]) => void;
  /** Their order counts: the first is the main one. */
  ranked?: boolean;
  /** How many there can be, when something else takes a place too. */
  max?: number;
  /** Music, a kind of music, Podcast or Interview picked for a video: it is of that kind then. */
  onKind?: (kind: FiledKind, by: number) => void;
  /** The search has the focus from the start (not on touch screens: the keyboard would cover the list). */
  focus?: boolean;
  /** Above the list. */
  children?: ReactNode;
}) {
  const [typed, setTyped] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus || matchMedia('(pointer: coarse)').matches) return;
    const raf = requestAnimationFrame(() =>
      field.current?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(raf);
  }, [focus]);

  const { one: word, many: words } = GENRE_WORDS[kind];
  const full = value.length >= max;
  const other = (id: number) =>
    onKind && kind === 'video' ? kindWith(id) : null;
  const toggle = (id: number) => {
    const to = other(id);
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (to) onKind?.(to, id);
    else if (!full) onChange([...value, id]);
  };
  const all =
    onKind && kind === 'video'
      ? [
          ...genresFor(kind),
          ...MUSIC_VIDEO_GENRES.filter((g) => g.name !== 'Other'),
        ]
      : genresFor(kind);
  const found = typed.trim() ? findGenres(all, typed) : null;
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!found?.length) return;
      toggle(found[0].id);
      setTyped('');
    } else if (e.key === 'Backspace' && !typed && value.length)
      onChange(value.slice(0, -1));
    else if (e.key === 'Escape' && typed) {
      e.preventDefault();
      e.stopPropagation();
      setTyped('');
    }
  };

  const chips = (list: readonly Genre[]) => (
    <div className="genre-chips">
      {list.map((g) => {
        const on = value.includes(g.id);
        return (
          <button
            key={g.id}
            type="button"
            className="chip"
            aria-pressed={on}
            disabled={!on && full && !other(g.id)}
            onClick={() => toggle(g.id)}
          >
            <CategoryIcon id={g.id} /> {g.name}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="genre-picker">
      <label className="nameswitch-search">
        <Search aria-hidden="true" />
        <input
          ref={field}
          className="input"
          type="search"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={`Find a ${word}`}
          aria-label={`Find a ${word}`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      {children}
      <p className="genre-status" role="status">
        {full
          ? `${max} is the most. Take one off to pick another.`
          : value.length === 0
            ? `Pick up to ${max} ${words}.`
            : ranked && value.length > 1
              ? `${value.length} of ${max} · ${genreName(value[0])} is the main one`
              : `${value.length} of ${max}`}
      </p>
      <div className="genre-groups">
        {found ? (
          found.length ? (
            chips(found)
          ) : (
            <p className="genre-none">
              No {word} is called “{typed.trim()}”.
            </p>
          )
        ) : kind === 'video' ? (
          VIDEO_GROUPS.map((group) => (
            <section key={group.name} aria-label={group.name}>
              <h4>{group.name}</h4>
              {chips(group.genres)}
            </section>
          ))
        ) : (
          chips(genresFor(kind))
        )}
      </div>
    </div>
  );
}
