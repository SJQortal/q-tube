// What moves on a video's picture while the mouse is on it: the short silent clip its publisher's
// browser made (lib/hoverClip.ts), or its pictures one after the other where there is no clip, it
// does not play here, or motion is reduced. On a touch screen the clip of the card in the middle
// plays once by itself (lib/clipTurns.ts). Used wherever a video's or a title's picture has a
// preview; a picture that is not pointed at costs nothing.
import clsx from 'clsx';
import { useEffect, useReducer, useRef, useState, type JSX, type RefObject, type SyntheticEvent } from 'react';
import { selfPlaying, takeTurn } from '../lib/clipTurns';
import { isPlayable } from '../lib/hoverClip';
import { letGoRef } from '../lib/letGo';
import { reducedMotion } from '../lib/motion';
import { watchOnScreen } from '../lib/onScreen';
import { useExtracts, useHoverClip } from '../lib/queries';
import { pageScroll, useIsShown } from '../lib/router';
import { layerOpen, useUi } from '../lib/store';
import { coversPage } from '../lib/touchGestures';
import { canHover, type Hover } from '../lib/useHover';

// ---------------------------------------------------------------- by itself, on a touch screen

/** No clip starts by itself, and one that did stops: not in the way of anything, and not against the wish for less. */
const free = (): boolean =>
  !document.hidden &&
  !reducedMotion() &&
  !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData &&
  !layerOpen() &&
  !coversPage() &&
  // Open over the page too, but not among those: the search list of a wide screen, the edit window.
  !document.querySelector('.sbox-panel') &&
  !useUi.getState().studio &&
  // A video of yours plays: on the page, in the bar or in the floating window.
  ![...document.querySelectorAll<HTMLMediaElement>('video:not(.hover-clip), audio')].some((m) => !m.paused && !m.ended);

const turns = selfPlaying<Element>({
  boxOf: (el) => el.getBoundingClientRect(),
  view: () => (pageScroll() ?? document.documentElement).getBoundingClientRect(),
  free,
});
/** So much of the picture shows, or its card does not count. */
const IN_VIEW = 0.6;
let onView: IntersectionObserver | null = null;

/** Only listens (passive): a tap, a scroll and a long press go where they always went. */
function listen(): IntersectionObserver {
  const passive = { capture: true, passive: true };
  window.addEventListener('scroll', turns.scrolled, passive);
  for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) window.addEventListener(type, (e) => turns.touched(e.touches.length > 0), passive);
  document.addEventListener('visibilitychange', () => (document.hidden ? turns.stop() : turns.rest()));
  return new IntersectionObserver((entries) => entries.forEach((e) => turns.seen(e.target, e.intersectionRatio >= IN_VIEW, !e.isIntersecting)), { threshold: [0, IN_VIEW] });
}

/** The card's turn to play by itself begins and ends (`play`), until the returned function is called. */
function waitForTurn(el: Element, play: (on: boolean) => void): () => void {
  onView ??= listen();
  const leave = turns.add(el, play);
  onView.observe(el);
  return () => {
    onView?.unobserve(el);
    leave();
  };
}

// ---------------------------------------------------------------- what shows

/** The classes of the pictures and of the line under them, in each place. */
const LOOKS = {
  thumb: { frame: 'frame', bar: 'hover-bar' },
  card: { frame: 'scr-card-frame', bar: null },
  stage: { frame: 'scr-stage-frame', bar: 'scr-stage-bar' },
} as const;

export function HoverClip({ name, metadataId, clip, hover, box, look, extracts = false, frames }: {
  /** The listing; empty for a title without one. */
  name?: string;
  metadataId?: string;
  /** Its listing has a clip. */
  clip?: boolean;
  hover: Hover;
  /** The picture this is over. */
  box: RefObject<HTMLElement | null>;
  look: keyof typeof LOOKS;
  /** Its listing has pictures to read, or may have. */
  extracts?: boolean;
  /** The pictures, where they are there already. */
  frames?: readonly string[] | null;
}): JSX.Element | null {
  const key = `${name}/${metadataId}`;
  // The clip that turned out not to play here.
  const [bad, setBad] = useState('');
  // Not on a page that is kept under a video.
  const shown = useIsShown();
  const has = Boolean(clip && name && metadataId) && bad !== key && shown;
  const [turn, setTurn] = useState(false);
  useEffect(() => {
    if (has && box.current && !canHover()) return waitForTurn(box.current, setTurn);
  }, [has, key, box]);
  const { on, end } = hover;
  useEffect(() => {
    if (!shown) end();
  }, [shown, end]);
  // Reduce motion was turned on while a clip plays: the pictures now.
  const [, drawAgain] = useReducer((n: number) => n + 1, 0);

  if (!shown || !(on || turn)) return null;
  const still = !turn && reducedMotion();
  if (!has || still) return on ? <Pictures name={name} metadataId={metadataId} look={look} read={extracts && !frames} frames={frames} /> : null;
  // (A tap counts as the mouse coming too: on a touch screen the clip plays by itself or not at all.)
  if (!turn && !canHover()) return null;
  return <Clip key={key} name={name!} metadataId={metadataId!} box={box} alone={turn} onEnd={end} onBad={() => setBad(key)} onStill={drawAgain} />;
}

/** A clip that does not start within this time does not play here (ms). */
const START_MS = 3000;

function Clip({ name, metadataId, box, alone, onEnd, onBad, onStill }: { name: string; metadataId: string; box: RefObject<HTMLElement | null>; alone: boolean; onEnd(): void; onBad(): void; onStill(): void }): JSX.Element | null {
  const clip = useHoverClip(name, metadataId);
  /** The part that plays; -1 until the first picture is there. */
  const [part, setPart] = useState(-1);
  const [tall, setTall] = useState(false);
  const over = (played: boolean) => {
    if (!alone) onEnd();
    else if (box.current) turns.over(box.current, played);
  };
  const latest = useRef({ over, onBad });
  useEffect(() => {
    latest.current = { over, onBad };
  });

  useEffect(() => takeTurn(() => latest.current.over(false)), []);
  // Scrolled away under a mouse that lies still.
  useEffect(() => (box.current ? watchOnScreen(box.current, (on) => !on && latest.current.over(false)) : undefined), [box]);
  const playing = part >= 0;
  useEffect(() => {
    if (clip === null) latest.current.onBad();
    if (!clip || playing) return;
    const t = window.setTimeout(() => !document.hidden && latest.current.onBad(), START_MS);
    return () => clearTimeout(t);
  }, [clip, playing]);

  // The size can change on the way: it is looked at each time.
  const measure = ({ currentTarget: { videoWidth: w, videoHeight: h } }: SyntheticEvent<HTMLVideoElement>) => (isPlayable(w, h) ? setTall(h > w) : onBad());

  if (!clip) return null;
  return (
    <>
      <video
        ref={letGoRef}
        className={clsx('hover-clip', playing && 'on', tall && 'tall')}
        src={clip.url}
        muted
        autoPlay
        loop={!alone}
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        tabIndex={-1}
        aria-hidden="true"
        onLoadedMetadata={measure}
        onResize={measure}
        onPlaying={() => setPart((p) => Math.max(p, 0))}
        onTimeUpdate={(e) => {
          const at = Math.floor(e.currentTarget.currentTime / clip.len);
          // One that is longer than it says does not go on for ever.
          if (alone && (at >= clip.at.length || !free())) over(at >= clip.at.length);
          else if (!alone && reducedMotion()) onStill();
          else if (playing) setPart(Math.min(at, clip.at.length - 1));
        }}
        onEnded={() => over(true)}
        onError={onBad}
      />
      <div className="clip-bar" aria-hidden="true">
        {clip.at.map((_, n) => (
          <i key={n} className={part === n ? 'on' : undefined} />
        ))}
      </div>
    </>
  );
}

/** The four pictures of the listing, one after the other, as long as the pointer is there. */
function Pictures({ name = '', metadataId = '', look, read, frames }: { name?: string; metadataId?: string; look: keyof typeof LOOKS; read: boolean; frames?: readonly string[] | null }): JSX.Element | null {
  const { data } = useExtracts(name, metadataId, read);
  const list = frames ?? data ?? [];
  const many = list.length > 1;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!many) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 650);
    return () => clearInterval(t);
  }, [many]);
  if (!many) return null;
  const shown = tick % list.length;
  const { frame, bar } = LOOKS[look];
  return (
    <>
      {list.map((src, n) => (
        <img key={n} src={src} alt="" aria-hidden="true" className={clsx(frame, shown === n && 'show')} draggable={false} />
      ))}
      {bar && (
        <div className={bar} aria-hidden="true">
          {list.map((_, n) => (
            <i key={n} className={shown === n ? 'on' : undefined} />
          ))}
        </div>
      )}
    </>
  );
}
