import clsx from 'clsx';
import { ChevronDown, ListMusic, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { keepMessagesClear } from '../../lib/barClear';
import { t } from '../../lib/i18n.ts';
import { useLanguage } from '../../lib/language';
import { attachBarSwipe } from '../../lib/minimize';
import {
  attachMusic,
  closeMusic,
  closeNowPlaying,
  openNowPlaying,
  useMusicPlayer,
  useMusicTime,
  useSongNow,
} from '../../lib/music/player';
import { artistLabel } from '../../lib/music/song';
import type { Song } from '../../lib/music/types';
import { usePlayerHost } from '../../lib/playerHost';
import { useRoute } from '../../lib/router';
import { useLayer } from '../../lib/store';
import { lazyPage } from '../lazyPage';
import { IconButton, Spinner } from '../ui';
import {
  LikeSong,
  MusicControls,
  MusicSeek,
  MusicVolume,
  SongLoaded,
} from './MusicControls';
import { SongCover } from './SongCover';
import { useMusicWord } from './useMusicWord';
import '../../styles/music-player.css';

const NowPlaying = lazyPage(
  () => import('./NowPlaying'),
  (m) => m.NowPlaying,
  () => (
    <div className="music-now-wait" role="status" aria-label={t('Loading')}>
      <Spinner large />
    </div>
  )
);

/**
 * The app's music player (lib/music/player.ts): the one <audio> element, the bar at the bottom,
 * and the Now playing view it opens. Always mounted by Shell. There is one bar on screen: the mini
 * player's while a video is in it, and on the page of a video that took over from the music none.
 */
export function MusicPlayer() {
  const audio = useRef<HTMLAudioElement>(null);
  useLayoutEffect(() => attachMusic(audio.current!), []);
  const song = useSongNow();
  const open = useMusicPlayer((s) => s.open);
  const gaveWay = useMusicPlayer((s) => s.gaveWay);
  const place = usePlayerHost((s) => s.place);
  // The bar and the view are made again in another language; the song goes on.
  const language = useLanguage((s) => s.language);
  return (
    <>
      <audio ref={audio} className="music-audio" preload="auto" />
      {song && place !== 'mini' && !(place === 'page' && gaveWay) && (
        <MusicBar key={language} song={song} />
      )}
      {song && open && <NowFrame key={`now-${language}`} />}
    </>
  );
}

function MusicBar({ song }: { song: Song }) {
  const bar = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLElement>(null);
  const word = useMusicWord();
  useLayoutEffect(() => keepMessagesClear(bar.current!), []);
  // Phones: up opens Now playing, down or sideways puts the player away.
  useEffect(
    () =>
      attachBarSwipe(bar.current!, {
        expand: openNowPlaying,
        close: closeMusic,
      }),
    []
  );
  useLayoutEffect(() => {
    const draw = () => {
      const { time, duration } = useMusicTime.getState();
      if (line.current)
        line.current.style.transform = `scaleX(${duration ? Math.min(1, time / duration) : 0})`;
    };
    draw();
    return useMusicTime.subscribe(draw);
  }, []);
  return (
    <div
      className="music-bar"
      ref={bar}
      role="region"
      aria-label={t('Music player')}
      onKeyDown={(e) => {
        // Space presses the button it is on, also right after a click: not the video's Play as well.
        if (e.key === ' ') e.stopPropagation();
      }}
    >
      <div className="mb-line" aria-hidden="true">
        <SongLoaded />
        <i ref={line} />
      </div>
      <div className="mb-left">
        <button
          type="button"
          className="mb-song"
          onClick={openNowPlaying}
          aria-label={t('Now playing: {title}. Open the player and the queue', {
            title: song.title,
          })}
        >
          <SongCover cover={song.cover} className="mb-cover" />
          <span className="mb-text">
            <b className="truncate">{song.title}</b>
            <span
              className={
                word ? clsx('music-word', word.bad && 'bad') : 'faint truncate'
              }
              aria-hidden={word ? true : undefined}
            >
              {word?.text ?? artistLabel(song)}
            </span>
            <span className="sr-only" role="status">
              {word?.spoken}
            </span>
          </span>
        </button>
        <LikeSong song={song} />
      </div>
      <div className="mb-mid">
        <MusicControls />
        <MusicSeek />
      </div>
      <div className="mb-right">
        <MusicVolume />
        <IconButton
          label={t('Queue')}
          className="mb-queue"
          onClick={openNowPlaying}
        >
          <ListMusic />
        </IconButton>
        <IconButton
          label={t('Close the player')}
          className="mb-close"
          onClick={closeMusic}
        >
          <X />
        </IconButton>
      </div>
    </div>
  );
}

/** The Now playing view over the whole app. Escape, Back and a page change close it. */
function NowFrame() {
  const box = useRef<HTMLDivElement>(null);
  useLayer(true, closeNowPlaying);
  const { nav } = useRoute();
  const openedAt = useRef(nav);
  useEffect(() => {
    if (openedAt.current !== nav) closeNowPlaying();
  }, [nav]);
  useEffect(() => {
    // Nothing behind it can be tapped, tabbed to or read out.
    const app = document.getElementById('root');
    if (app) app.inert = true;
    box.current?.focus({ preventScroll: true });
    return () => {
      if (app) app.inert = false;
      if (document.activeElement === document.body)
        document
          .querySelector<HTMLElement>('.mb-song')
          ?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div
      className="music-now"
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={t('Now playing')}
      tabIndex={-1}
    >
      <div className="mn-head">
        <IconButton label={t('Close')} onClick={closeNowPlaying}>
          <ChevronDown />
        </IconButton>
        <b>{t('Now playing')}</b>
      </div>
      <NowPlaying />
    </div>,
    document.body
  );
}
