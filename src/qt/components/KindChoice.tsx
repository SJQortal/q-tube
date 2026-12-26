// What a title is: a video, a movie, a TV series, music or a podcast. Equal tiles in the middle, above the
// genres (GenreField.tsx, GenresDialog.tsx), with the icons and colours of the Publish button's menu.
import { Film, Mic, Music, Tv, Video } from 'lucide-react';
import type { FiledKind } from '../lib/genres';
import '../styles/genres.css';

const KINDS: { id: FiledKind; label: string; icon: typeof Video }[] = [
  { id: 'video', label: 'Video', icon: Video },
  { id: 'movie', label: 'Movie', icon: Film },
  { id: 'series', label: 'TV Series', icon: Tv },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'podcast', label: 'Podcast', icon: Mic },
];

export function KindChoice({
  value,
  onChange,
}: {
  value: FiledKind;
  onChange: (next: FiledKind) => void;
}) {
  return (
    <div className="kind-choice" role="group" aria-label="What it is">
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
          {label}
        </button>
      ))}
    </div>
  );
}
