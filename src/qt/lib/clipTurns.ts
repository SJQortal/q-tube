// Which hover clip plays (components/HoverClip.tsx): one at a time in the whole app, whoever
// started it. On a touch screen nothing points at a card, so clips play by themselves there: once
// the page has lain still for about a second, the card nearest to the middle of the screen plays
// its clip, once. Nothing here is of the browser, so that a test can run it.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

let playing: (() => void) | null = null;
/** A clip starts and the one that played stops. Returns what to call when it is over. */
export function takeTurn(stop: () => void): () => void {
  const before = playing;
  playing = stop;
  before?.();
  return () => {
    if (playing === stop) playing = null;
  };
}

/** The card whose middle is nearest to the middle of `view`; of two just as near, the first one. */
export function mostCentral<T>(cards: Iterable<T>, boxOf: (card: T) => Box, view: Box): T | null {
  let best: T | null = null;
  let least = Infinity;
  for (const card of cards) {
    const b = boxOf(card);
    const far = Math.hypot(b.left + b.width / 2 - view.left - view.width / 2, b.top + b.height / 2 - view.top - view.height / 2);
    if (far < least) [best, least] = [card, far];
  }
  return best;
}

/** How long the page lies still, without a finger on it, before a clip plays by itself (ms). */
export const REST_MS = 1000;
/** A card that moved further than this was scrolled (px). */
const MOVED = 10;

/** What a set of cards has to know of the screen. */
export interface Screen<T> {
  boxOf(card: T): Box;
  /** Where the page shows. */
  view(): Box;
  /** Nothing keeps clips from playing by themselves now. */
  free(): boolean;
}

/** The cards of a touch screen that have a clip, and whose turn it is to play it. */
export function selfPlaying<T>(screen: Screen<T>) {
  const cards = new Map<T, { play(on: boolean): void; inView: boolean; played: boolean }>();
  let now: { card: T; at: Box } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;

  const look = () => {
    timer = undefined;
    if (held || now || !screen.free()) return;
    const inView = [...cards.keys()].filter((c) => cards.get(c)?.inView);
    const card = mostCentral(inView, screen.boxOf, screen.view());
    const c = card === null ? undefined : cards.get(card);
    // The one in the middle had its turn: the page stays quiet, the clips do not go round.
    if (card === null || !c || c.played) return;
    now = { card, at: screen.boxOf(card) };
    c.play(true);
  };
  /** Looks for the next one a moment from now (from the last scroll or touch, not from the first). */
  const rest = () => {
    clearTimeout(timer);
    timer = cards.size && !held ? setTimeout(look, REST_MS) : undefined;
  };
  /** The clip of `card` is over: it `played` to its end, or it was stopped and may start again. */
  const over = (card: T, played: boolean) => {
    if (now?.card !== card) return;
    now = null;
    const c = cards.get(card);
    if (!c) return;
    c.played = played;
    c.play(false);
  };

  return {
    /** A card with a clip came. `play`: its turn begins or ends. Returns the function that takes it away. */
    add(card: T, play: (on: boolean) => void): () => void {
      cards.set(card, { play, inView: false, played: false });
      return () => {
        over(card, false);
        cards.delete(card);
      };
    },
    /** How much of it shows changed. Once it is `gone` altogether it may play again when it comes back. */
    seen(card: T, inView: boolean, gone: boolean) {
      const c = cards.get(card);
      if (!c) return;
      c.inView = inView;
      if (gone) c.played = false;
      if (!inView) over(card, false);
      else if (timer === undefined) rest();
    },
    /** Something on the page scrolled: maybe only a row elsewhere. */
    scrolled() {
      if (now) {
        const b = screen.boxOf(now.card);
        if (Math.hypot(b.left - now.at.left, b.top - now.at.top) > MOVED) over(now.card, false);
      }
      rest();
    },
    /** A finger is on the screen (true), or the last one has left it. */
    touched(on: boolean) {
      held = on;
      rest();
    },
    /** The page is out of sight. */
    stop() {
      if (now) over(now.card, false);
    },
    rest,
    over,
  };
}
