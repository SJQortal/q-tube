import clsx from 'clsx';
import { AudioLines, GripVertical, ListPlus, PlaySquare } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { t, tc } from '../../lib/i18n.ts';
import { SOURCE_NAMES } from '../../lib/music/parse';
import {
  clearNext,
  moveInQueue,
  playItem,
  removeFromQueue,
  useMusicPlayer,
  useSongNow,
  watchVideo,
} from '../../lib/music/player';
import { pageOfArtist } from '../../lib/music/queries';
import type { QueueItem } from '../../lib/music/queue';
import { artistLabel } from '../../lib/music/song';
import type { Song } from '../../lib/music/types';
import { isVideoSong } from '../../lib/music/videoSong';
import { playlistCount, toSave } from '../../lib/playlistSongs';
import { channelPath, Link } from '../../lib/router';
import { scrollerOf } from '../../lib/scroller';
import { songTarget } from '../../lib/sources/links';
import { openPlaylistEditor } from '../playlist/actions';
import { SourceLink } from '../SourceLink';
import { T } from '../T';
import { Button } from '../ui';
import { LongList } from './LongList';
import {
  LikeSong,
  MusicControls,
  MusicSeek,
  MusicVolume,
} from './MusicControls';
import { CoverOfSong } from './SongCover';
import { SongMenu } from './SongMenu';
import { useMusicWord } from './useMusicWord';

/** The inside of the Now playing view (MusicPlayer.tsx): the song with its controls, and the queue. */
export function NowPlaying() {
  const song = useSongNow();
  const word = useMusicWord();
  if (!song) return null;
  return (
    <div className="mn-body">
      <section className="mn-song" aria-label={t('This song')}>
        <Picture key={song.key} song={song} />
        <div className="mn-about">
          <div className="mn-names">
            <h2 className="clamp-2">{song.title}</h2>
            {song.artist ? (
              <Link
                className="mn-artist truncate"
                to={pageOfArtist(song, song.artist)}
              >
                {song.artist}
              </Link>
            ) : (
              <span className="mn-artist truncate">{artistLabel(song)}</span>
            )}
            <span className="mn-by faint">
              <span className="truncate">
                <T
                  text="Published by <a>{name}</a>"
                  tags={{
                    a: (x) => <Link to={channelPath(song.name)}>{x}</Link>,
                  }}
                  vars={{ name: song.name }}
                />
              </span>
              <span aria-hidden="true">·</span>
              <SourceLink
                to={songTarget(song)}
                name={SOURCE_NAMES[song.source]}
              />
            </span>
          </div>
          <LikeSong song={song} />
          <SongMenu song={song} playing />
        </div>
        <p
          className={clsx('mn-word music-word', word?.bad && 'bad')}
          aria-hidden="true"
        >
          {word?.text}
        </p>
        <span className="sr-only" role="status">
          {word?.spoken}
        </span>
        <MusicSeek />
        <MusicControls big />
        <MusicVolume />
      </section>
      <Queue />
    </div>
  );
}

/** The big picture, and on the one of a music video the way to its page. */
function Picture({ song }: { song: Song }) {
  if (!isVideoSong(song))
    return <CoverOfSong song={song} className="mn-cover" />;
  return (
    <div className="mn-cover mn-video">
      <CoverOfSong song={song} whole />
      <button
        type="button"
        className="mn-watch"
        aria-label={t('Watch the video')}
        onClick={() => watchVideo(song)}
      >
        <PlaySquare aria-hidden />
        <span>{t('Watch the video')}</span>
      </button>
    </div>
  );
}

const ROW = 60;
/** This close to the edge of the list, a dragged song scrolls it. */
const EDGE = 56;

function Queue() {
  const queue = useMusicPlayer((s) => s.queue);
  const from = queue.at + 1;
  const next = queue.items.slice(from);
  const videos = next.filter((x) => isVideoSong(x.song)).length;
  const box = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const held = useRef<
    | (Drag & {
        id: number;
        startY: number;
        startScroll: number;
        pointer: number;
        y: number;
      })
    | null
  >(null);
  const port = useCallback(
    () => scrollerOf(box.current!.querySelector<HTMLElement>('.long-list')!),
    []
  );

  const follow = useCallback(() => {
    const h = held.current;
    if (!h) return;
    const dy = h.y - h.startY + port().scrollTop - h.startScroll;
    const count = useMusicPlayer.getState().queue.items.length - from;
    const to = Math.min(count - 1, Math.max(0, h.from + Math.round(dy / ROW)));
    h.dy = dy;
    h.to = to;
    setDrag({ from: h.from, to, dy });
  }, [from, port]);
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame = 0;
    const go = () => {
      frame = requestAnimationFrame(go);
      const h = held.current;
      if (!h) return;
      const p = port();
      const r = p.getBoundingClientRect();
      const by = h.y < r.top + EDGE ? -8 : h.y > r.bottom - EDGE ? 8 : 0;
      if (!by) return;
      const was = p.scrollTop;
      p.scrollTop += by;
      if (p.scrollTop !== was) follow();
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [dragging, follow, port]);
  const drop = (keep: boolean) => {
    const h = held.current;
    held.current = null;
    setDrag(null);
    if (h && keep && h.to !== h.from) moveInQueue(h.id, from + h.to);
  };
  // Another song plays meanwhile: the places have moved, and the drag ends.
  useEffect(() => {
    held.current = null;
  }, [from]);
  const [at, setAt] = useState(from);
  if (at !== from) {
    setAt(from);
    if (drag) setDrag(null);
  }

  const grip = (item: QueueItem, i: number) => (
    <button
      type="button"
      className="mq-grip"
      aria-label={t('Move “{title}”: drag, or press the arrow keys', {
        title: item.song.title,
      })}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = {
          id: item.id,
          from: i,
          to: i,
          dy: 0,
          startY: e.clientY,
          y: e.clientY,
          startScroll: port().scrollTop,
          pointer: e.pointerId,
        };
        setDrag({ from: i, to: i, dy: 0 });
      }}
      onPointerMove={(e) => {
        if (held.current?.pointer !== e.pointerId) return;
        held.current.y = e.clientY;
        follow();
      }}
      onPointerUp={() => drop(true)}
      onPointerCancel={() => drop(false)}
      onLostPointerCapture={() => drop(false)}
      onKeyDown={(e) => {
        const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!by) return;
        e.preventDefault();
        const to = i + by;
        if (to >= 0 && to < next.length) moveInQueue(item.id, from + to);
      }}
    >
      <GripVertical />
    </button>
  );

  return (
    <section
      className="mn-queue"
      ref={box}
      aria-label={t('Queue')}
      data-dragging={drag ? '' : undefined}
    >
      <div className="mq-head">
        <h3>{tc('in the queue', 'Next')}</h3>
        <span className="faint">
          {next.length ? playlistCount(videos, next.length - videos) : ''}
        </span>
        <div className="mq-acts">
          <Button
            size="sm"
            variant="ghost"
            icon={<ListPlus />}
            onClick={saveQueue}
          >
            {t('Save as playlist')}
          </Button>
          {next.length > 0 && (
            <Button size="sm" variant="ghost" onClick={clearNext}>
              {tc('the queue', 'Clear')}
            </Button>
          )}
        </div>
      </div>
      {next.length ? (
        <LongList
          count={next.length}
          rowHeight={ROW}
          rowKey={(i) => next[i].id}
          label={t('Songs that play next')}
          keep={drag?.from}
          rowStyle={(i) => placed(drag, i)}
        >
          {(i) => (
            <div className={clsx('mq-row', drag?.from === i && 'held')}>
              {grip(next[i], i)}
              <button
                type="button"
                className="mq-song"
                onClick={() => playItem(next[i].id)}
                aria-label={t('Play {title} by {artist}', {
                  title: next[i].song.title,
                  artist: artistLabel(next[i].song),
                })}
              >
                <CoverOfSong song={next[i].song} className="mq-cover" />
                <span className="mq-text">
                  <b className="truncate">{next[i].song.title}</b>
                  <span className="faint truncate">
                    {artistLabel(next[i].song)}
                  </span>
                </span>
              </button>
              <SongMenu
                song={next[i].song}
                onRemove={() => removeFromQueue(next[i].id)}
              />
            </div>
          )}
        </LongList>
      ) : (
        <div className="mq-none">
          <AudioLines aria-hidden />
          <p>
            {t(
              'Nothing after this song. Add songs with Play next or Add to queue in their menu.'
            )}
          </p>
        </div>
      )}
    </section>
  );
}

/** Opens the editor over this view with a new playlist of everything in the player, in its order. */
function saveQueue(): void {
  const { items, at } = useMusicPlayer.getState().queue;
  openPlaylistEditor({
    mode: 'new',
    start: toSave(
      items.map((x) => x.song),
      at
    ),
  });
}

/** A song on its way to another place: from and to which row, and how far it has been dragged (px). */
interface Drag {
  from: number;
  to: number;
  dy: number;
}
/** Where a row shows while one is dragged: that one under the finger, the others out of its way. */
function placed(d: Drag | null, i: number): CSSProperties | undefined {
  if (!d) return undefined;
  if (i === d.from)
    return {
      transform: `translateY(${i * ROW + d.dy}px)`,
      zIndex: 1,
      transition: 'none',
    };
  const by = i > d.from && i <= d.to ? -1 : i < d.from && i >= d.to ? 1 : 0;
  return { transform: `translateY(${(i + by) * ROW}px)` };
}
