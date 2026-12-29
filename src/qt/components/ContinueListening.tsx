// Continue listening on Home and on its own page: podcasts and songs, side by side.
import { Headphones, Loader2, Music2, Pause, Play, X } from 'lucide-react';
import { memo, useMemo } from 'react';
import { removeFromContinue } from '../lib/continueDismissed';
import { t } from '../lib/i18n.ts';
import { useSongPlaces } from '../lib/music/kept';
import { artistLabel } from '../lib/music/keys';
import { playOrPause, useMusicTime, useSongState } from '../lib/music/player';
import type { Song } from '../lib/music/types';
import { forgetList } from '../lib/music/videoList';
import { videoKeyOf } from '../lib/music/videoQueue';
import { podcastVideoPath } from '../lib/podcasts/paths';
import { navigate } from '../lib/router';
import { watchedShare, watchKey } from '../lib/watched.ts';
import { CoverOfSong } from './music/SongCover';
import { useOnScreen } from './music/useOnScreen';
import { ShelfRow } from './ShelfRow';
import { Avatar, Button, IconButton } from './ui';
import { useListening, type Heard } from './useListening';
import { VideoCard } from './VideoCard';
import '../styles/continue-listening.css';

export const LISTENING_PATH = '/continue/listening';
/** On Home. */
const IN_ROW = 16;
const CHECK_FIRST = 8;

/** How far a song is: the one in the player as it plays, a long one where it was left. */
function useSongShare(key: string, inPlayer: boolean): number | null {
  const now = useMusicTime((s) =>
    inPlayer ? watchedShare(s.time, s.duration) : null
  );
  const left = useSongPlaces((s) => {
    const p = inPlayer ? null : s.places[key];
    return p ? watchedShare(p.time, p.duration) : null;
  });
  return now ?? left;
}

/** A song as a card as wide as a video's. A press plays it, and the others of `songs` after it. */
const SongCard = memo(function SongCard({
  songs,
  index,
  delay,
}: {
  songs: readonly Song[];
  index: number;
  delay: number;
}) {
  const [ref, visible] = useOnScreen<HTMLButtonElement>();
  const song = songs[index];
  const state = useSongState(song.key);
  const share = useSongShare(song.key, state !== null);
  const plays = state === 'playing' || state === 'getting';
  const said = {
    title: song.title,
    artist: artistLabel(song),
    name: song.name,
  };
  return (
    <button
      ref={ref}
      type="button"
      className="vcard listen-card"
      style={{ animationDelay: `${Math.min(delay, 12) * 25}ms` }}
      data-state={state ?? undefined}
      aria-label={
        plays
          ? t('Pause {title} by {artist}, published by {name}', said)
          : t('Play {title} by {artist}, published by {name}', said)
      }
      onClick={() => playOrPause(songs, index, true)}
    >
      <span className="vthumb">
        <CoverOfSong
          song={song}
          visible={visible}
          whole
          className="listen-cover"
        />
        <span className="listen-state" aria-hidden="true">
          {state === 'getting' ? (
            <Loader2 className="wait" />
          ) : plays ? (
            <Pause fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
        </span>
        <span className="duration listen-kind" aria-hidden="true">
          <Music2 />
        </span>
        {share !== null && (
          <span className="watched">
            <i style={{ width: `${share * 100}%` }} />
          </span>
        )}
      </span>
      <span className="vmeta">
        <Avatar name={song.name} size={36} />
        <span className="grow listen-text">
          <span className="vtitle clamp-2">{song.title}</span>
          <span className="vsub">
            <span className="truncate">{artistLabel(song)}</span>
          </span>
        </span>
      </span>
    </button>
  );
});

/** The cards, each with an X. `className`: of the box around each. */
export function ListeningCards({
  items,
  className,
}: {
  items: readonly Heard[];
  className: string;
}) {
  const songs = useMemo(
    () => items.flatMap((x) => (x.kind === 'song' ? [x.song] : [])),
    [items]
  );
  return items.map((x, i) => {
    const { key, title } =
      x.kind === 'song'
        ? x.song
        : {
            key: watchKey(x.episode.name, x.episode.metadataId),
            title: x.episode.title,
          };
    return (
      <div key={`${x.kind} ${key}`} className={className}>
        {x.kind === 'song' ? (
          <SongCard
            songs={songs}
            index={songs.indexOf(x.song)}
            delay={i % 24}
          />
        ) : (
          <VideoCard
            v={x.episode}
            delay={i % 24}
            progress={x.episode.progress}
            check
            to={podcastVideoPath(x.episode.name, x.episode.metadataId)}
            // What goes on after it is its own show, as from the row in Podcasts.
            onClick={() => forgetList(videoKeyOf(x.episode))}
          />
        )}
        <IconButton
          label={t('Remove from Continue listening')}
          size="sm"
          className="remove-btn"
          onClick={() => removeFromContinue([key], title, x.kind)}
        >
          <X />
        </IconButton>
      </div>
    );
  });
}

/** Home's row: the podcasts you did not finish and the songs you played last. */
export function ContinueListening() {
  const { items, loading } = useListening(CHECK_FIRST, IN_ROW);
  if (!items.length) return null;
  const [first] = items;
  return (
    <ShelfRow
      title={t('Continue listening')}
      to={LISTENING_PATH}
      icon={<Headphones />}
      count={loading ? 0 : items.length}
      first={first.kind === 'song' ? first.song.key : videoKeyOf(first.episode)}
      continued
      action={
        <Button
          size="sm"
          variant="ghost"
          onClick={() => navigate(LISTENING_PATH)}
        >
          {t('See all')}
        </Button>
      }
    >
      {loading ? (
        Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="shelf-item skeleton-card" />
        ))
      ) : (
        <ListeningCards items={items} className="shelf-item removable" />
      )}
    </ShelfRow>
  );
}
