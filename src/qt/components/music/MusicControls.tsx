// What the music bar and the Now playing view are made of: the buttons, the seek bar, the volume,
// and the line that says what goes on.
import clsx from 'clsx';
import {
  Heart,
  Loader2,
  Pause,
  Play,
  Repeat as RepeatIcon,
  Repeat1,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { duration as fmt } from '../../lib/format';
import { msg, t, tc, tn, tr } from '../../lib/i18n.ts';
import { toggleLiked, useIsLiked } from '../../lib/music/kept';
import {
  nextSong,
  previousSong,
  seekMusic,
  setMusicVolume,
  setRepeat,
  setShuffle,
  skipMusic,
  toggleMusic,
  toggleMusicMute,
  useMusicPlayer,
  useMusicTime,
  useSongNow,
} from '../../lib/music/player';
import type { Repeat } from '../../lib/music/queue';
import type { Song } from '../../lib/music/types';
import { useSongSrc } from '../../lib/music/videoFile';
import { useNodeStreams } from '../../lib/nodeStreams';
import { WHEEL_IDLE, WHEEL_VOLUME, wheelStep } from '../../lib/playerKeys';
import { useSettings } from '../../lib/store';
import { useLoadedParts } from '../../lib/useStartWait';
import { IconButton } from '../ui';
import { useSlow } from './useMusicWord';

const NEXT_REPEAT: Record<Repeat, Repeat> = {
  off: 'all',
  all: 'one',
  one: 'off',
};
const REPEATS: Record<Repeat, string> = {
  off: msg('Repeat is off'),
  all: msg('Repeat the queue'),
  one: msg('Repeat this song'),
};

/** Back or forward in the song, by the step the video players have (Settings): it stands in the arrow. */
function SkipButton({ back }: { back?: boolean }) {
  const step = useSettings((s) => s.seekStep);
  const known = useMusicTime((s) => s.duration > 0);
  return (
    <IconButton
      label={
        back
          ? tn(step, 'Back {n} second', 'Back {n} seconds')
          : tn(step, 'Forward {n} second', 'Forward {n} seconds')
      }
      className={clsx('mc-skip', back ? 'mc-back' : 'mc-ahead')}
      onClick={() => skipMusic(back ? -step : step)}
      disabled={!known}
    >
      {back ? <RotateCcw /> : <RotateCw />}
      <span aria-hidden="true">{step}</span>
    </IconButton>
  );
}

export function MusicControls({ big }: { big?: boolean }) {
  const on = useMusicPlayer((s) => s.on);
  const problem = useMusicPlayer((s) => s.problem !== null);
  const shuffle = useMusicPlayer((s) => s.queue.shuffle);
  const repeat = useMusicPlayer((s) => s.queue.repeat);
  const last = useMusicPlayer(
    (s) => s.queue.repeat === 'off' && s.queue.at >= s.queue.items.length - 1
  );
  const slow = useSlow();
  const play = problem ? t('Try again') : tc('verb', on ? 'Pause' : 'Play');
  return (
    <div className={clsx('music-controls', big && 'big')}>
      <IconButton
        label={shuffle ? t('Shuffle is on') : t('Shuffle is off')}
        className="mc-shuffle"
        active={shuffle}
        aria-pressed={shuffle}
        onClick={() => setShuffle(!shuffle)}
      >
        <Shuffle />
      </IconButton>
      <IconButton
        label={t('Previous song')}
        className="mc-prev"
        onClick={previousSong}
      >
        <SkipBack fill="currentColor" />
      </IconButton>
      <SkipButton back />
      <button
        type="button"
        className="mc-play"
        aria-label={play}
        data-tip={play}
        onClick={toggleMusic}
      >
        {problem ? (
          <RotateCw />
        ) : on ? (
          <Pause fill="currentColor" />
        ) : (
          <Play fill="currentColor" className="mc-nudge" />
        )}
        {slow && <Loader2 className="mc-wait" aria-hidden />}
      </button>
      <SkipButton />
      <IconButton
        label={t('Next song')}
        className="mc-next"
        onClick={nextSong}
        disabled={last}
      >
        <SkipForward fill="currentColor" />
      </IconButton>
      <IconButton
        label={tr(REPEATS[repeat])}
        className="mc-repeat"
        active={repeat !== 'off'}
        onClick={() => setRepeat(NEXT_REPEAT[repeat])}
      >
        {repeat === 'one' ? <Repeat1 /> : <RepeatIcon />}
      </IconButton>
    </div>
  );
}

export function LikeSong({ song }: { song: Song }) {
  const liked = useIsLiked(song.key);
  return (
    <IconButton
      label={liked ? t('Remove from Liked songs') : t('Like this song')}
      className={clsx('music-like', liked && 'on')}
      aria-pressed={liked}
      onClick={() => toggleLiked(song)}
    >
      <Heart fill={liked ? 'currentColor' : 'none'} />
    </IconButton>
  );
}

/** Louder and quieter: a slider beside the speaker, the mouse wheel over either. */
export function MusicVolume() {
  const volume = useMusicPlayer((s) => s.volume);
  const muted = useMusicPlayer((s) => s.muted);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let run = WHEEL_IDLE;
    // As the video player's: the page does not scroll there, and Ctrl+wheel stays the page's zoom.
    const onWheel = (e: WheelEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        !e.deltaY ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
      )
        return;
      e.preventDefault();
      const w = wheelStep(run, e.deltaY, e.deltaMode, e.timeStamp);
      run = w.run;
      const s = useMusicPlayer.getState();
      if (w.step && (w.step > 0 || !s.muted))
        setMusicVolume(s.volume + w.step * WHEEL_VOLUME);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const v = muted ? 0 : volume;
  const Icon = v === 0 ? VolumeX : v < 0.5 ? Volume1 : Volume2;
  return (
    <div className="music-volume" ref={box}>
      <IconButton
        label={v === 0 ? t('Unmute') : t('Mute')}
        onClick={toggleMusicMute}
      >
        <Icon />
      </IconButton>
      <input
        type="range"
        min={0}
        max={1}
        step={0.02}
        value={v}
        onChange={(e) => setMusicVolume(Number(e.target.value))}
        aria-label={t('Volume')}
        aria-valuetext={`${Math.round(v * 100)}%`}
        style={{ ['--v' as string]: `${v * 100}%` }}
      />
    </div>
  );
}

const clock = (s: number) => fmt(Math.max(0, Math.floor(s))) || '0:00';
/** An arrow key on the seek bar: this many seconds. */
const KEY_STEP = 5;

/** The parts of the song that are on the node, in grey, on one that plays it while it fetches it. */
export function SongLoaded() {
  const src = useSongSrc(useSongNow());
  const streams = useNodeStreams();
  const parts = useLoadedParts(streams ? src : null);
  return parts?.map((p) => (
    <span
      key={p.from}
      className="ms-loaded"
      style={{ left: `${p.from * 100}%`, width: `${(p.to - p.from) * 100}%` }}
    />
  ));
}

/** The seek bar with the time on its left and the length on its right. Drawn by hand: it moves all the time. */
export function MusicSeek() {
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLElement>(null);
  const knob = useRef<HTMLElement>(null);
  const now = useRef<HTMLSpanElement>(null);
  const drag = useRef<{
    id: number;
    left: number;
    width: number;
    to: number;
  } | null>(null);
  const [held, setHeld] = useState(false);
  const known = useMusicTime((s) => s.duration > 0);
  const length = useMusicTime((s) => (s.duration ? clock(s.duration) : '-:--'));
  const draw = useCallback((at: number, d: number) => {
    const f = d ? Math.min(1, Math.max(0, at / d)) : 0;
    if (fill.current) fill.current.style.transform = `scaleX(${f})`;
    if (knob.current) knob.current.style.left = `${f * 100}%`;
    const text = clock(at);
    if (now.current && now.current.textContent !== text)
      now.current.textContent = text;
    const b = bar.current;
    if (!b) return;
    b.setAttribute('aria-valuenow', String(Math.floor(at)));
    b.setAttribute('aria-valuemax', String(Math.floor(d)));
    b.setAttribute(
      'aria-valuetext',
      d
        ? tc('the time played', '{time} of {length}', {
            time: text,
            length: clock(d),
          })
        : text
    );
  }, []);
  useLayoutEffect(() => {
    const sync = () => {
      const { time, duration } = useMusicTime.getState();
      if (!drag.current) draw(time, duration);
    };
    sync();
    return useMusicTime.subscribe(sync);
  }, [draw]);

  const point = (x: number) => {
    const d = drag.current;
    const { duration } = useMusicTime.getState();
    if (!d) return;
    d.to = Math.min(1, Math.max(0, (x - d.left) / d.width)) * duration;
    draw(d.to, duration);
  };
  const end = (e: React.PointerEvent, keep: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    setHeld(false);
    if (keep) seekMusic(d.to);
    const { time, duration } = useMusicTime.getState();
    draw(time, duration);
  };
  return (
    <div className="music-seek" data-held={held ? '' : undefined}>
      <span className="ms-time" ref={now} aria-hidden="true" />
      <div
        ref={bar}
        className="ms-bar"
        role="slider"
        tabIndex={0}
        aria-label={tc('move to another moment', 'Seek')}
        aria-valuemin={0}
        aria-disabled={!known}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary || !known) return;
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            left: r.left,
            width: r.width || 1,
            to: 0,
          };
          setHeld(true);
          point(e.clientX);
        }}
        onPointerMove={(e) => {
          if (drag.current?.id === e.pointerId) point(e.clientX);
        }}
        onPointerUp={(e) => end(e, true)}
        // The system took the touch: no seek.
        onPointerCancel={(e) => end(e, false)}
        onKeyDown={(e) => {
          const { time, duration } = useMusicTime.getState();
          const to: number | undefined = {
            ArrowLeft: time - KEY_STEP,
            ArrowDown: time - KEY_STEP,
            ArrowRight: time + KEY_STEP,
            ArrowUp: time + KEY_STEP,
            Home: 0,
            End: duration,
          }[e.key];
          if (
            to === undefined ||
            !duration ||
            e.ctrlKey ||
            e.metaKey ||
            e.altKey
          )
            return;
          e.preventDefault();
          // Not the video player's keys as well.
          e.stopPropagation();
          seekMusic(to);
        }}
      >
        <div className="ms-track">
          <SongLoaded />
          <i ref={fill} />
        </div>
        <i className="ms-knob" ref={knob} />
      </div>
      <span className="ms-time">{length}</span>
    </div>
  );
}
