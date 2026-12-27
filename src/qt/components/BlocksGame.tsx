import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type PointerEvent as Press } from 'react';
import { Blocks, COLS, playOn, ROWS } from '../lib/blocks.ts';
import { t, tc } from '../lib/i18n.ts';
import { spacePresses } from '../lib/keyFocus';
import { reducedMotion } from '../lib/motion';
import { coversPage } from '../lib/touchGestures';
import { T } from './T';
import '../styles/blocks.css';

/**
 * A small game for the wait on the loading screen (Lite): falling pieces, full rows go. It plays
 * itself until somebody takes over, with ← or →, a tap or a swipe. The video starts when it can,
 * also in the middle of a game: that one goes on at the next wait.
 */

const BEST_KEY = 'qt.blocks';
/** One step of the game that plays itself, and how long a full row or a full field shows. */
const OWN_STEP_MS = 120;
const FULL_ROW_MS = 160;
const OVER_MS = 900;
/** Nobody has touched it for so long: it plays itself again. */
const LEFT_MS = 10 * 60_000;
/** So soon after their last key or tap somebody plays: the pieces take a while to fall. */
const PLAYING_MS = 8000;
/** Keys and taps meant for the game that come so soon after it don't seek or pause the video. */
const AFTER_MS = 900;

const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];
/** They have their own use for these keys, a slider too. */
const FIELD = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
const isTyping = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(FIELD));
/** A window, a menu or the list of peers lies over it. */
const isCovered = () => coversPage() || Boolean(document.querySelector('.qdl-panel, .qp-menu'));

function readBest(): number {
  try {
    return Number(JSON.parse(localStorage.getItem(BEST_KEY) || '{}').best) || 0;
  } catch {
    return 0;
  }
}

/** The game goes on from one loading screen to the next. */
const game = {
  blocks: new Blocks(),
  /** Somebody took over. */
  isTaken: false,
  /** Also in this wait: until then their pieces stay where they are. */
  isOn: false,
  touchedAt: 0,
  closedAt: 0,
  /** When the pieces last came down: a move to the side doesn't hold up the next step. */
  fellAt: 0,
  /** The keys of the game that are down. */
  held: new Set<string>(),
  /** Where it was on the screen when it was last played. */
  place: null as DOMRect | null,
  best: readBest(),
};

const isPlaying = () => game.isTaken && game.isOn && Date.now() - game.touchedAt < PLAYING_MS;

function begin(isTaken: boolean) {
  game.blocks = new Blocks();
  game.isTaken = isTaken;
}

/** How long the pieces stay as they are now. */
function stepMs(): number {
  const { blocks, isTaken } = game;
  if (blocks.over) return OVER_MS;
  if (blocks.full.length) return FULL_ROW_MS;
  return isTaken ? blocks.fallMs : OWN_STEP_MS;
}

function noteRows() {
  if (!game.isTaken || game.blocks.rows <= game.best) return;
  game.best = game.blocks.rows;
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify({ best: game.best }));
  } catch {
    /* storage unavailable */
  }
}

let stopHolding: (() => void) | null = null;
/** The video starts under the fingers of somebody who plays: what they still press isn't for it. */
function holdBack() {
  const until = Date.now() + AFTER_MS;
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => {
    // A key that is still down repeats for as long as it is held
    if (!e.repeat) game.held.delete(e.key);
    const isMeant = e.repeat ? game.held.has(e.key) : Date.now() < until;
    if (!isMeant || !KEYS.includes(e.key) || isTyping(e.target) || isCovered()) return;
    game.held.add(e.key);
    stop(e);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    game.held.delete(e.key);
    end();
  };
  /** One that began here ends here. */
  let isPressed = false;
  const onPress = (e: MouseEvent) => {
    const r = game.place;
    const isMeant =
      Date.now() < until && !!r && !isCovered() &&
      e.clientX > r.left - 14 && e.clientX < r.right + 14 && e.clientY > r.top - 10 && e.clientY < r.bottom + 10;
    if (e.type === 'pointerdown') isPressed = isMeant;
    if (isMeant || isPressed) stop(e);
    if (e.type === 'click') isPressed = false;
  };
  const presses = ['pointerdown', 'pointerup', 'click'] as const;
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  presses.forEach((type) => window.addEventListener(type, onPress, true));
  const end = () => {
    if (Date.now() >= until && !game.held.size && !isPressed) stopHolding?.();
  };
  const timers = [AFTER_MS, AFTER_MS + 2000].map((ms) => window.setTimeout(end, ms + 10));
  stopHolding = () => {
    stopHolding = null;
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    presses.forEach((type) => window.removeEventListener(type, onPress, true));
  };
}

/** Not in the mini player, scrolled away or under something. */
function isInSight(el: HTMLElement | null): el is HTMLElement {
  if (!el || document.hidden || isCovered()) return false;
  const { top, bottom, height } = el.getBoundingClientRect();
  return height > 0 && top > -height / 2 && bottom < innerHeight + height / 2;
}

/** `still`: something lies over it. */
export function BlocksGame({ still }: { still: boolean }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const field = useRef<HTMLDivElement>(null);
  const [calm] = useState(reducedMotion);
  const { blocks, isTaken, isOn } = game;

  // A new wait: a game that was left long ago plays itself again.
  useEffect(() => {
    stopHolding?.();
    // The player swaps one loading screen for another in the middle of a wait
    if (Date.now() - game.closedAt > 300) game.isOn = false;
    if (game.isTaken && Date.now() - game.touchedAt > LEFT_MS) begin(false);
    redraw();
  }, []);
  // As it goes, not after the next paint: a key in between would reach the video.
  useLayoutEffect(
    () => () => {
      game.closedAt = Date.now();
      if (isPlaying()) holdBack();
    },
    [],
  );

  const falls = !still && (isTaken ? isOn : !calm);
  const wait = stepMs();
  useEffect(() => {
    if (!falls) return;
    let timer = 0;
    const step = () => {
      const left = game.fellAt + stepMs() - performance.now();
      if (left > 2) {
        timer = window.setTimeout(step, left);
        return;
      }
      if (!isInSight(field.current)) {
        // Nobody sees it: it waits for them.
        game.isOn = false;
        redraw();
        timer = window.setTimeout(step, 300);
        return;
      }
      if (game.blocks.over) {
        // Played to the end and left: it plays itself.
        const isLeft = Date.now() - game.touchedAt > 2 * OVER_MS + 5000;
        begin(game.isTaken && !isLeft);
      } else if (game.isTaken) {
        game.blocks.fall();
        noteRows();
      } else {
        playOn(game.blocks);
      }
      game.fellAt = performance.now();
      redraw();
      timer = window.setTimeout(step, stepMs());
    };
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [falls, isTaken, wait]);

  const play = useCallback((act: (b: Blocks) => unknown) => {
    // The rows until now weren't theirs, nor is its speed
    if (!game.isTaken) game.blocks.rows = 0;
    game.isTaken = true;
    game.place = field.current?.getBoundingClientRect() ?? null;
    game.touchedAt = Date.now();
    game.isOn = true;
    const { cells, piece } = game.blocks;
    act(game.blocks);
    if (game.blocks.cells !== cells || game.blocks.piece.y !== piece.y) game.fellAt = performance.now();
    noteRows();
    redraw();
  }, []);

  useEffect(() => {
    if (still) return;
    const onKey = (e: KeyboardEvent) => {
      if (!KEYS.includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return;
      if (isTyping(e.target) || !isInSight(field.current)) return;
      // Until then ↑ and ↓ scroll the page, and Space plays or pauses.
      if (!isPlaying() && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.key === ' ' && e.target instanceof Element && spacePresses(e.target)) return;
      e.preventDefault();
      game.held.add(e.key);
      if (e.repeat && (e.key === 'ArrowUp' || e.key === ' ')) {
        game.touchedAt = Date.now();
        return;
      }
      play((b) => {
        if (e.key === 'ArrowLeft') b.move(-1);
        else if (e.key === 'ArrowRight') b.move(1);
        else if (e.key === 'ArrowUp') b.turn();
        else if (e.key === 'ArrowDown') b.fall();
        else b.drop();
      });
    };
    // Before the player's own keys, which leave alone what is taken here.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [still, play]);

  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => void game.held.delete(e.key);
    const onBlur = () => game.held.clear();
    // Somebody who goes on to the page has their keys there: the pieces wait for them.
    const onElsewhere = (e: Event) => {
      const stage = field.current?.closest('.qplayer, .scr-stage-trailer');
      if (!game.isOn || !stage || !(e.target instanceof Node) || stage.contains(e.target)) return;
      game.isOn = false;
      redraw();
    };
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerdown', onElsewhere, true);
    window.addEventListener('focusin', onElsewhere, true);
    return () => {
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerdown', onElsewhere, true);
      window.removeEventListener('focusin', onElsewhere, true);
    };
  }, []);

  // A finger or the mouse: a tap turns, sideways moves, down lowers it, a flick down drops it.
  const drag = useRef<{ id: number; x: number; y: number; at: number; left: number; top: number; moved: boolean } | null>(null);
  const cellOf = () => (field.current?.clientWidth ?? 0) / COLS || 12;
  const onDown = (e: Press) => {
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = [e.clientX, e.clientY];
    drag.current = { id: e.pointerId, x, y, at: e.timeStamp, left: x, top: y, moved: false };
    if (isPlaying()) game.touchedAt = Date.now();
  };
  const onMove = (e: Press) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    // Not less than a finger can aim at.
    const step = Math.max(cellOf(), 14);
    const across = Math.trunc((e.clientX - d.x) / step);
    if (across) {
      d.x += across * step;
      d.moved = true;
      play((b) => {
        for (let i = 0; i < Math.abs(across); i++) b.move(Math.sign(across));
      });
    }
    const down = Math.trunc((e.clientY - d.y) / step);
    if (down > 0) {
      d.y += down * step;
      d.moved = true;
      play((b) => {
        const { cells } = b;
        for (let i = 0; i < down && b.cells === cells; i++) b.fall();
        // It lies: the next one isn't this finger's.
        if (b.cells !== cells) drag.current = null;
      });
    }
  };
  const onUp = (e: Press) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const took = e.timeStamp - d.at;
    const isTap = took < 500 && Math.hypot(e.clientX - d.left, e.clientY - d.top) < 10;
    if (isTap && !d.moved) play((b) => b.turn());
    if (d.moved && took < 250 && e.clientY - d.top > 40) play((b) => b.drop());
  };

  const now = new Set(blocks.over || blocks.full.length ? [] : blocks.pieceCells);
  const cells = Array.from({ length: COLS * ROWS }, (_, i) => {
    const kind = blocks.cells[i];
    const name = now.has(i) ? 'now' : !kind ? undefined : blocks.full.includes(Math.floor(i / COLS)) ? 'full' : `on k${kind % 3}`;
    return <i key={i} className={name} />;
  });

  return (
    <>
      <div
        ref={field}
        className="qbl"
        data-over={blocks.over || undefined}
        data-taken={isTaken || undefined}
        data-no-swipe
        data-no-minimize
        aria-hidden
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={(e) => {
          if (drag.current?.id === e.pointerId) drag.current = null;
        }}
      >
        {cells}
      </div>
      <div className="qbl-side" aria-hidden>
        {isTaken ? (
          <>
            <T n={blocks.rows} one="<b>{n}</b> <s>row</s>" text="<b>{n}</b> <s>rows</s>" tags={{ b: (x) => <b>{x}</b>, s: (x) => <span>{x}</span> }} />
            {game.best > 0 && <small>{tc('most rows in a game', 'Best {n}', { n: game.best })}</small>}
            {!isOn && <small>{t('Your game goes on when you do')}</small>}
          </>
        ) : (
          <>
            <span>{t('Play while you wait')}</span>
            <small className="qbl-keys">
              <kbd>←</kbd>
              <kbd>→</kbd>
              <kbd>↑</kbd>
              <kbd>↓</kbd>
            </small>
            <small className="qbl-touch">{t('Tap to turn, swipe to move')}</small>
          </>
        )}
      </div>
    </>
  );
}
