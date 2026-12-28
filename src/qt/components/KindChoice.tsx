// What a title is: a video, a movie, a TV series, a podcast or music. Equal tiles in the middle, above the
// genres (GenreField.tsx, GenresDialog.tsx), with the icons, colours and order of the Publish button's menu.
import { Film, Mic, Music, Tv, Video } from 'lucide-react';
import type { FiledKind } from '../lib/genres';
import { msg, t, tr } from '../lib/i18n.ts';
import '../styles/genres.css';

const KINDS: { id: FiledKind; label: string; icon: typeof Video }[] = [
  { id: 'video', label: msg('Video'), icon: Video },
  { id: 'movie', label: msg('Movie'), icon: Film },
  { id: 'series', label: msg('TV Series ## one series'), icon: Tv },
  { id: 'podcast', label: msg('Podcast'), icon: Mic },
  { id: 'music', label: msg('Music'), icon: Music },
];

export function KindChoice({
  value,
  onChange,
}: {
  value: FiledKind;
  onChange: (next: FiledKind) => void;
}) {
  return (
    <div className="kind-choice" role="group" aria-label={t('What it is')}>
      {KINDS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="kind-tile"
          data-kind={id}
          aria-pressed={value === id}
          onClick={() => value !== id && onChange(id)}
        >
          <span className="kind-icon" aria-hidden="true">
            <Icon />
          </span>
          {tr(label)}
        </button>
      ))}
    </div>
  );
}
