// How long until a video can start: what the loading screen counts down (components/QdnLoader.tsx).
// A node that streams says how many of the pieces that a player needs first are there (Qortal Core,
// localStartChunkCount). How many are missing, and how long none came, says about how long that takes.
// It is a guess: most starts are quick, and some wait long for one piece. So the seconds only ever go
// down, slower when it takes longer, and when that is no use any more it says how many pieces are here.
// Any other node starts a video only when it has all of it: there it is how much of the file is here
// (wholeWait).
// Pure, so it can be tested on its own.
import { num } from './format.ts';
import { msg, t, tc, tn } from './i18n.ts';
import { canStart, TOGETHER } from './streaming.ts';
import type { ResourceStatus } from './types';

/** Until something is measured: pieces (512 KB) a second that a node usually gets. */
const USUAL_PACE = 3;
/** So many pieces the usual pace counts as, next to those that came. */
const USUAL_WEIGHT = 1;
/**
 * So long it takes until a player can start when one piece is missing (ms). For more pieces it is less
 * than that for each (MISSING_COUNTS), and longer the longer none came (SILENCE_COUNTS): most starts are
 * quick, but one that waits for somebody slow may take many times that. From recorded starts, so that two
 * of three moments are not later than it says.
 */
const USUAL_REST = 4700;
const MISSING_COUNTS = 0.5;
const SILENCE_COUNTS = 0.6;
/** So much the pace of the pieces counts next to that (0-1): it says little of the last one. */
const PACE_COUNTS = 0.15;
/** All of a file takes so much longer than the pace of its pieces says: the last ones come slowly. */
const REST_IS_SLOWER = 1.15;
/** So many of those have to come before their pace is known (fewer of a small file): the first ones come slowly. */
const ENOUGH_SEEN = 10;
/** Only the last while tells how fast it is now. */
const LOOK_BACK = 20_000;
/** From the last piece to the first picture. */
const OPENING = 800;
/** Sooner than shown: the number runs so much faster that it is right after about this long (ms). */
const CATCH_UP = 3000;
/** Later than shown: its seconds last longer, up to so many times. Longer than that and it is no use. */
const LONGEST_SECOND = 2.5;
/** The same once it is known that more is needed than was said: that is no sign of a slow download. */
const LONGEST_GROWN = 5;
/** More than so many times what was needed before is such a change (the node's count is off by one at times). */
const GREW = 1.5;
/** A number below this only stands there (ms). */
const LEAST = 1500;
/** Nobody sent anything for so long: no telling when it goes on. */
const STUCK = 12_000;
/** Long for finding somebody who has the video. */
const LONG_SEARCH = 20_000;
/** Pieces come for so long, but not the first one of the video. */
const LONG_FOUND = 10_000;
/** No answer for so long: the node is away, or the video is opened again later. */
const LONG_SILENCE = 15_000;
/** Nobody looked for so long: the screen was closed. */
const LOOKED_AWAY = 2000;
/** A node that streams says so by its third answer. */
const ANSWERS = 3;
/** Pieces that a player needs beyond the place where it starts. */
const BEYOND = 6;
/** So many are the last few, at most. */
const FEW = 10;
/** "Almost there" is said for so long, and while the last piece came no longer ago than that (ms). */
const ALMOST_FOR = 8000;
/** The place where it was left may still be read: no number for so long (ms), it would be the wrong one. */
const UNREAD_FOR = 8000;
/** So much further in (0-1) is another place. Less than that is the length, which became known better. */
const ANOTHER_PLACE = 0.02;

/** The pieces of a file, or those for its start: how many are here, and how long the others take. */
class Pieces {
  private counts: { at: number; have: number }[] = [];
  private cameAt = 0;
  /** Milliseconds for one piece, as it was when the last one came. */
  private each = 0;
  private readonly isStart: boolean;
  /** So many came while it counted. */
  private came = 0;
  have = 0;
  need = 0;
  /** Pieces a second, once it was long enough to tell. */
  pace: number | null = null;

  /** `emptyAt`: when there was none yet. `isStart`: these are the few that a player needs first. */
  constructor(emptyAt: number | null, isStart = false) {
    this.isStart = isStart;
    if (emptyAt != null) this.counts.push({ at: emptyAt, have: 0 });
  }

  /** `pace`: pieces a second, as far as known from before. */
  note(have: number, need: number, now: number, pace: number) {
    const isFirst = !this.need;
    const last = this.have;
    const isNew = isFirst || have > last;
    if (!isFirst) this.came += Math.max(0, have - last);
    if (isNew) this.cameAt = now;
    this.have = have;
    this.need = need;
    // The time until the first one came was the search for somebody who has it.
    if (!isFirst && !this.came) this.counts = [];
    this.counts.push({ at: now, have });
    while (this.counts.length > 2 && now - this.counts[1].at >= LOOK_BACK)
      this.counts.shift();
    const { at, have: before } = this.counts[0];
    const came = Math.max(0, have - before);
    // Nothing yet says nothing of the pace.
    const took = came ? (now - at) / 1000 : 0;
    // Nor does a while without a piece (rest() counts that).
    if (isNew || !this.came)
      this.each = ((took + USUAL_WEIGHT / pace) / (came + USUAL_WEIGHT)) * 1000;
    // Measured anew only while pieces come: a pause says nothing of the next video.
    if (have > last && came >= 4 && took >= 3) this.pace = came / took;
  }

  // `need`: as many as that, or all of them.

  missing(need = this.need) {
    return Math.max(0, need - this.have);
  }

  /** Only the last few are missing. */
  isFew(need = this.need) {
    const few = Math.min(FEW, need / (this.isStart ? 5 : 10));
    return this.missing(need) <= Math.max(1, few);
  }

  /** So many came that the pace says how long a wait for most of a file takes. */
  isKnown(need = this.need) {
    return this.came >= Math.min(ENOUGH_SEEN, Math.max(3, need / 4));
  }

  /** For so long none came (ms). */
  silent(now: number) {
    return now - this.cameAt;
  }

  /** How long it takes from now on, as far as the pieces tell (ms); null when none is missing. */
  rest(now: number, need = this.need): number | null {
    const missing = this.missing(need);
    if (!missing) return null;
    const paced = missing * this.each;
    const silent = this.silent(now);
    if (!this.isStart) return REST_IS_SLOWER * paced + 2 * silent + OPENING;
    const usual =
      USUAL_REST *
      missing ** MISSING_COUNTS *
      (1 + silent / 1000) ** SILENCE_COUNTS;
    return paced ** PACE_COUNTS * usual ** (1 - PACE_COUNTS) + OPENING;
  }
}

/** The longer one of two waits; null when neither is one. */
const longer = (a: number | null, b: number | null): number | null =>
  a == null || b == null ? (a ?? b) : Math.max(a, b);

/**
 * What is shown of one wait, whatever it waits for by turns: the seconds never go up, words that took
 * their place stay, and the bar never goes back. Another wait gets a new one.
 */
class Shown {
  /** The time that is shown (ms), what it began with, and from when it is. */
  private left = 0;
  private atFirst = 0;
  private at = 0;
  /** How long it takes from a moment on (ms); null when all that it needs is there. */
  private rest: (now: number) => number | null = () => null;
  private longest = LONGEST_SECOND;
  /** It takes much longer than was shown: no number any more. */
  private isLate = false;
  /** When it said that it is almost there. */
  private almostAt: number | null = null;
  private isAlmostOver = false;
  /** 0-1. */
  bar = 0;

  /**
   * Lets what is shown run on to now. From the first look at it on it only goes down: faster than the
   * clock when it is sooner, and slower when it is later.
   */
  run(now: number) {
    if (!this.at) return;
    for (;;) {
      const missing = this.rest(this.at);
      const rest = missing ?? OPENING;
      if (
        missing != null &&
        (this.left < LEAST || rest > this.longest * this.left)
      )
        this.isLate = true;
      const step = Math.min(250, now - this.at);
      if (step <= 0) return;
      const over = this.left - rest;
      const pace =
        over > 0 || missing == null
          ? 1 + Math.max(0, over) / CATCH_UP
          : this.left / rest;
      this.left = Math.max(0, this.left - step * pace);
      this.at += step;
    }
  }

  /** The seconds to show, when it takes as long as `rest` says; null when it is too late for that. */
  seconds(now: number, rest: (now: number) => number | null): number | null {
    this.run(now);
    this.rest = rest;
    if (!this.at) {
      this.at = now;
      this.left = this.atFirst = rest(now) ?? OPENING;
    }
    this.run(now);
    return this.isLate ? null : Math.ceil(this.left / 1000);
  }

  /**
   * It is known now that it needs much more: the seconds that are shown may last longer than for a slow
   * download. (With none shown yet the first number is right at once.)
   */
  slowDown() {
    if (this.at) this.longest = LONGEST_GROWN;
  }

  /** How much of the time is over, 0-1. */
  passed(): number {
    // A little behind the seconds: it still moves when these were too few.
    return this.atFirst ? 1 - (this.left / this.atFirst) ** 0.7 : 0;
  }

  /** The bar goes on to there, and never back. */
  goOn(progress: number): number {
    return (this.bar = Math.max(this.bar, progress));
  }

  /** What can be said instead of a number, when few pieces are missing and none came for so long. */
  ending(isFew: boolean, silent: number, now: number) {
    if (!this.isLate || !isFew) return { almost: false, last: false };
    this.almostAt ??= now;
    if (silent > ALMOST_FOR || now - this.almostAt > ALMOST_FOR)
      this.isAlmostOver = true;
    return { almost: !this.isAlmostOver, last: this.isAlmostOver };
  }
}

export interface StartWait {
  /**
   * `connect`: the node has not answered yet. `search`: nobody has sent a piece since. `found`:
   * pieces come, but not the first one, which tells how many it needs. `start`: the first seconds
   * come (without `seconds` once it is later than these said). `whole`: it only starts with all of it,
   * or from a place further in. `fetch`: the same on a node that does not stream (wholeWait).
   * `stuck`: some are here and no more come. `build`: all are there.
   * `broken`: the node could not put it together. `blocked`: nor does it want to. `ready`: it opens.
   */
  phase:
    | 'connect'
    | 'search'
    | 'found'
    | 'start'
    | 'whole'
    | 'fetch'
    | 'stuck'
    | 'build'
    | 'broken'
    | 'blocked'
    | 'ready';
  /** 0-1 on the way to the start, null while that is open. It never goes back within a wait. */
  progress: number | null;
  /** That is the way to the start, not the share of `need` pieces: it is drawn with as many cells as ever. */
  timed: boolean;
  /** Seconds to the start, 0 once it is due; null when nobody can tell. Never more than before within a wait. */
  seconds: number | null;
  /** How much of the file is here, instead of the seconds: on a node that does not stream. */
  percent: number | null;
  /** Pieces, when all of them are needed, or once it is later than the seconds said. */
  have: number | null;
  need: number | null;
  /** No seconds any more, but few pieces are missing: it can start any moment. Said for some seconds only. */
  almost: boolean;
  /** Few are missing, and it takes longer than that. */
  last: boolean;
  /**
   * `search`, `found`: it already takes long. `whole`: a node that streams needs all of this one.
   * `stuck`: the node says that pieces are missing.
   */
  unusual: boolean;
}

/** What a player waits for, other than the start of its video. */
export interface WaitFor {
  /** It broke off, and goes on when the node has all of it. */
  whole?: boolean;
  /**
   * It starts further in, 0-1 of its length: the node sends that once the download is there. Null: how
   * long it is, and so how far in that is, is not known.
   */
  from?: number | null;
  /** Pieces that it needs beyond that place, when not as many as a video. */
  beyond?: number;
  /** It may still turn out that it starts further in: the place where it was left is not read yet. */
  unread?: boolean;
}

const wait = (
  phase: StartWait['phase'],
  more: Partial<StartWait> = {}
): StartWait => ({
  phase,
  progress: null,
  timed: false,
  seconds: null,
  percent: null,
  have: null,
  need: null,
  almost: false,
  last: false,
  unusual: false,
  ...more,
});

/** The wait on a node that does not stream, from its last answer. */
export function wholeWait(s: ResourceStatus | null): StartWait {
  if (!s) return wait('connect');
  if (s.status === 'READY' || TOGETHER.includes(s.status))
    return wait('build', { progress: 1 });
  const need = s.totalChunkCount || null;
  // Pieces that nobody has: how many there are says little then.
  const isStuck = s.status === 'MISSING_DATA';
  const have = need && !isStuck ? Math.min(s.localChunkCount ?? 0, need) : null;
  const progress =
    have != null
      ? have / need!
      : s.percentLoaded
        ? Math.min(1, s.percentLoaded / 100)
        : null;
  return wait(isStuck ? 'stuck' : 'fetch', {
    progress,
    percent: progress != null ? Math.floor(progress * 100) : null,
    ...(have != null && { have, need }),
    unusual: isStuck,
  });
}

/** `from` (WaitFor) of a player: a saved place counts from 5 s in, a link's moment always. */
export function startsFrom(p: {
  startAt?: number;
  startExact?: boolean;
  length?: number | null;
}): number | null {
  const at = p.startAt ?? 0;
  if (at <= (p.startExact ? 0 : 5)) return 0;
  return p.length ? Math.min(1, at / p.length) : null;
}

/** What is known of one file, from every answer of the node (`note`). */
export class StartClock {
  /** From the last download that was long enough to tell. */
  private static pace = USUAL_PACE;
  private s: ResourceStatus | null = null;
  private answers = 0;
  private streams = false;
  private notedAt = 0;
  private firstAt = 0;
  /** The pieces that were there at first. */
  private first: number | null = null;
  private cameAt = 0;
  private foundAt = 0;
  private emptyAt: number | null = null;
  private toStart: Pieces | null = null;
  private toEnd: Pieces | null = null;
  /** What is shown of the wait for the start, and of the one for all of it. */
  private untilStart = new Shown();
  private untilWhole = new Shown();
  /** It could start at the last look. */
  private hasStarted = false;
  private from = 0;
  private isUnread = false;
  /** Somebody looks at it all the time, from then to then. */
  private looksFrom = 0;
  private lookedAt = 0;

  static forgetPace() {
    StartClock.pace = USUAL_PACE;
  }

  note(s: ResourceStatus, now: number) {
    // Opened again later: another wait. (Not for somebody who waited all along for the node to answer.)
    if (now - this.notedAt > LONG_SILENCE && !this.isWatched(now)) {
      this.first = this.emptyAt = null;
      this.toStart = this.toEnd = null;
      this.untilStart = new Shown();
      this.untilWhole = new Shown();
      this.firstAt = this.cameAt = now;
      this.foundAt = 0;
    }
    // Up to now it was as the last answer said.
    this.untilStart.run(now);
    this.untilWhole.run(now);
    this.answers++;
    this.notedAt = now;
    const have = s.localChunkCount ?? 0;
    this.first ??= have;
    if (have > (this.s?.localChunkCount ?? 0)) this.cameAt = now;
    if (have > Math.max(1, this.first)) this.foundAt ||= now;
    this.s = s;
    if (!have) this.emptyAt = now;
    if (s.streamable !== undefined) this.streams = true;
    if (s.status === 'READY' || !have || !s.totalChunkCount) return;

    const total = s.totalChunkCount;
    this.toEnd ??= new Pieces(this.emptyAt);
    this.toEnd.note(have, total, now, StartClock.pace);
    if (this.toEnd.pace) StartClock.pace = this.toEnd.pace;
    const { localStartChunkCount: some, totalStartChunkCount: enough } = s;
    if (some === undefined || !enough) return;
    // An index at the end of the file tells only then how much a player needs.
    const before = this.toStart?.need;
    if (before && enough > GREW * before) this.untilStart.slowDown();
    this.toStart ??= new Pieces(this.emptyAt, true);
    this.toStart.note(some, enough, now, StartClock.pace);
  }

  /** Somebody has looked at it since the last answer. */
  private isWatched(now: number): boolean {
    return this.looksFrom <= this.notedAt && now - this.lookedAt <= LOOKED_AWAY;
  }

  /** The node's last answer. */
  get last(): ResourceStatus | null {
    return this.s;
  }

  /** How many pieces of the whole file are not here yet; null while the node has not said. */
  get missing(): number | null {
    const { totalChunkCount: total = 0, localChunkCount: have = 0 } =
      this.s ?? {};
    return total ? Math.max(0, total - have) : null;
  }

  read(
    now: number,
    waitFor: WaitFor = {}
  ): StartWait {
    const { whole = false, beyond = BEYOND, unread = false } = waitFor;
    const isSomewhere = waitFor.from === null;
    // (Somewhere: the last piece is the only one that is surely enough.)
    const from = isSomewhere ? 1 : (waitFor.from ?? 0);
    const s = this.s;
    if (now - this.lookedAt > LOOKED_AWAY) {
      this.looksFrom = now;
      // It had started, and stops for more of it: another wait.
      if (this.hasStarted) this.untilStart = new Shown();
      this.hasStarted = false;
    }
    this.lookedAt = now;
    if (from > this.from + ANOTHER_PLACE) {
      // Somebody went further in: another wait. A place that only became known is the same one.
      if (this.isUnread) this.untilStart.slowDown();
      else this.untilStart = new Shown();
    }
    this.from = from;
    this.isUnread = unread;
    const shown = whole ? this.untilWhole : this.untilStart;
    // The bar as it was, while the node says nothing of the start.
    const before =
      shown.bar && !whole ? { progress: shown.bar, timed: true } : {};
    if (!s || now - this.notedAt > LONG_SILENCE)
      return wait('connect', this.isWatched(now) ? before : {});

    const total = s.totalChunkCount ?? 0;
    const have = s.localChunkCount ?? 0;
    const place = from ? Math.min(total, Math.ceil(from * total) + beyond) : 0;
    const isAtPlace = !from || (total > 0 && have >= place);
    const isHeld = unread && !whole && now - this.firstAt < UNREAD_FOR;
    const isReady =
      s.status === 'READY' || (canStart(s) && !whole && isAtPlace && !isHeld);
    if (!whole) this.hasStarted = isReady;
    if (isReady) return wait('ready', { progress: 1 });
    if (TOGETHER.includes(s.status)) return wait('build', { progress: 1 });
    if (s.status === 'BUILD_FAILED') return wait('broken');
    if (s.status === 'BLOCKED') return wait('blocked');

    const { toStart, toEnd } = this;
    // One piece is only the list of the others, which a node often has of a video it never fetched.
    const isComing = have > Math.max(1, this.first ?? 0);
    if (isHeld && (isComing || canStart(s))) return wait('found', before);
    const stuck =
      isComing && have < total && now - this.cameAt > STUCK
        ? ({
            phase: 'stuck',
            seconds: null,
            almost: false,
            last: false,
            unusual: s.status === 'MISSING_DATA',
          } as const)
        : null;
    // The count of all may have one more: the list of them.
    const needsAll = toStart != null && total > 0 && toStart.need >= total - 1;
    if (!whole && !needsAll && isComing && toEnd && this.streams) {
      // How many pieces there are up to there nobody can tell, nor how long these take.
      if (isSomewhere) return wait('whole', { ...before, ...stuck });
      // The first seconds are needed as well, wherever it starts: the node sends nothing before.
      const needsStart = s.streamable === false;
      const ofStart = !needsStart
        ? 1
        : toStart
          ? toStart.have / toStart.need
          : 0.5;
      const rest = (at: number) =>
        longer(
          place ? toEnd.rest(at, place) : null,
          needsStart && toStart ? toStart.rest(at) : null
        );
      if (!isAtPlace) {
        // Without its first piece nobody can tell.
        const isKnown = toEnd.isKnown(place) && (toStart || !needsStart);
        return wait('whole', {
          have,
          need: place,
          progress: shown.goOn(Math.min(have / place, ofStart)),
          timed: true,
          seconds: isKnown ? shown.seconds(now, rest) : null,
          ...shown.ending(
            toEnd.isFew(place) && ofStart === 1,
            toEnd.silent(now),
            now
          ),
          ...stuck,
        });
      }
      if (toStart && needsStart) {
        const seconds = shown.seconds(now, rest);
        return wait('start', {
          progress: shown.goOn(
            Math.min(0.97, place ? ofStart : shown.passed())
          ),
          timed: true,
          seconds,
          ...((seconds == null || stuck) && {
            have: toStart.have,
            need: toStart.need,
          }),
          ...shown.ending(toStart.isFew(), toStart.silent(now), now),
          ...stuck,
        });
      }
    }
    const isAll =
      whole || needsAll || (!this.streams && this.answers >= ANSWERS);
    if (isAll && toEnd && have > 1) {
      return wait('whole', {
        have,
        need: total,
        progress: shown.goOn(have / total),
        seconds: toEnd.isKnown()
          ? shown.seconds(now, (at) => toEnd.rest(at))
          : null,
        ...shown.ending(toEnd.isFew(), toEnd.silent(now), now),
        unusual: this.streams && !whole,
        ...stuck,
      });
    }
    if (stuck) return wait('stuck', { have, need: total, ...before, ...stuck });
    return isComing
      ? wait('found', {
          ...before,
          unusual: this.streams && now - this.foundAt > LONG_FOUND,
        })
      : wait('search', { unusual: now - this.firstAt > LONG_SEARCH });
  }
}

/** Instead of a wait, when there is nothing to wait for. In English: translated where they are drawn (tr). */
export const NOT_ON_NETWORK = msg(
  'This video is not on the network (it may have been removed).'
);
export const SOUND_NOT_ON_NETWORK = msg(
  'This episode is not on the network (it may have been removed).'
);

/** The seconds as they are said: in minutes or hours when they are many. */
function measured(seconds: number): [number, 's' | 'min' | 'h'] {
  if (seconds < 100) return [seconds, 's'];
  const minutes = Math.round(seconds / 60);
  if (minutes < 100) return [minutes, 'min'];
  return [Math.round(minutes / 60), 'h'];
}

/** "8 s", "3 min", "2 h": in two parts, as the number is drawn larger. */
export function inTime(seconds: number): [string, string] {
  const [n, unit] = measured(seconds);
  if (unit === 's') return [num(n), tc('seconds, small after a number', 's')];
  if (unit === 'min')
    return [num(n), tc('minutes, small after a number', 'min')];
  return [num(n), tc('hours, small after a number', 'h')];
}

/** The same in one, for a line of text. */
export function timeText(seconds: number): string {
  const [n, unit] = measured(seconds);
  if (unit === 's') return t('{n} s', { n: num(n) });
  if (unit === 'min') return t('{n} min', { n: num(n) });
  return t('{n} h', { n: num(n) });
}

/** One piece is missing. */
export const isLastOne = (w: StartWait) => (w.need ?? 0) - (w.have ?? 0) === 1;

/** The wait for the small player: the seconds, or how many pieces are here. Null when nobody can tell. */
export function shortWait(w: StartWait): string | null {
  if (w.seconds) return timeText(w.seconds);
  if (w.have == null || !w.need) return null;
  const have = Math.min(w.have, w.need);
  return w.need < 100
    ? `${have}/${w.need}`
    : `${Math.floor((100 * have) / w.need)}%`;
}

/**
 * The wait in words. `auto`: it plays by itself then. `fetching`: the words for that on a node that does
 * not stream. `sound`: it is an episode of only sound.
 */
export function waitWords(
  w: StartWait,
  auto = true,
  fetching = t('Fetching from the Qortal network'),
  sound = false
): {
  /** The time in two parts (or how much is here: "45", "%"), null when there is none. */
  time: [string, string] | null;
  /** The line below that time. */
  line: string;
  /** All in one, for a look without a place for the number. */
  sentence: string;
  /** A small line more. */
  more: string | null;
  /** For screen readers, which would read out every second otherwise. */
  spoken: string;
} {
  const isCounted = w.have != null && w.need != null;
  const need = w.need ?? 0;
  const have = num(Math.min(w.have ?? 0, need));
  const pieces = isCounted
    ? tn(need, '{have} of {n} pieces', '{have} of {n} pieces', { have })
    : null;
  const say = (
    line: string,
    more: string | null = pieces
  ): ReturnType<typeof waitWords> => ({
    time: w.percent != null ? [num(w.percent), '%'] : null,
    line,
    sentence: line,
    more,
    spoken: line,
  });
  switch (w.phase) {
    case 'connect':
      return say(t('Contacting your node…'));
    case 'search':
      return w.unusual
        ? say(
            sound
              ? t('Still looking for the episode…')
              : t('Still looking for the video…'),
            sound
              ? tc('the episode', 'Nobody who has it answered yet')
              : tc('the video', 'Nobody who has it answered yet')
          )
        : say(
            sound ? t('Looking for the episode…') : t('Looking for the video…')
          );
    case 'found':
      return w.unusual
        ? say(
            sound
              ? tc('of the episode', 'Waiting for the beginning…')
              : tc('of the video', 'Waiting for the beginning…'),
            sound
              ? tc('of the episode', 'Nobody has sent its first piece yet')
              : tc('of the video', 'Nobody has sent its first piece yet')
          )
        : say(
            sound
              ? t('Found it, the episode is coming…')
              : t('Found it, the video is coming…')
          );
    case 'fetch':
      return say(fetching);
    case 'stuck':
      return say(
        w.unusual
          ? t('Some pieces are missing on the network — still trying…')
          : tc('of a file', 'Waiting for more pieces…')
      );
    case 'build':
      return say(
        sound ? t('Preparing the episode…') : t('Preparing the video…')
      );
    case 'broken':
      return say(
        sound
          ? t('Your node could not put the episode together.')
          : t('Your node could not put the video together.'),
        tc('the node', 'It tries again in a few minutes')
      );
    case 'blocked':
      return say(t('Your node blocks this channel.'));
    case 'ready':
      return say(
        auto
          ? tc('a video or song', 'Starting…')
          : sound
            ? tc('an episode', 'Ready…')
            : tc('a video', 'Ready…')
      );
    default: {
      const more =
        isCounted && w.unusual
          ? tn(
              need,
              'It needs all pieces first · {have} of {n} pieces',
              'It needs all pieces first · {have} of {n} pieces',
              { have }
            )
          : pieces;
      if (w.seconds == null)
        return say(
          w.almost
            ? tc('a video starts soon', 'Almost there…')
            : w.last
              ? isLastOne(w)
                ? tc('of a file', 'Waiting for the last piece…')
                : tc('of a file', 'Waiting for the last pieces…')
              : w.phase === 'start'
                ? sound
                  ? tc('of the episode', 'Waiting for more of the beginning…')
                  : tc('of the video', 'Waiting for more of the beginning…')
                : sound
                  ? t('Fetching the episode…')
                  : t('Fetching the video…'),
          more
        );
      if (!w.seconds)
        return say(tc('a video or song starts', 'Any moment now…'));
      const time = timeText(w.seconds);
      return {
        time: inTime(w.seconds),
        line: auto
          ? sound
            ? tc('the episode; under a large number: 12 s', 'until it starts')
            : tc('the video; under a large number: 12 s', 'until it starts')
          : sound
            ? tc('the episode; under a large number: 12 s', 'until it is ready')
            : tc('the video; under a large number: 12 s', 'until it is ready'),
        sentence: auto
          ? tc('a video or song; time: 12 s', 'Starts in about {time}', {
              time,
            })
          : sound
            ? tc('an episode; time: 12 s', 'Ready in about {time}', { time })
            : tc('a video; time: 12 s', 'Ready in about {time}', { time }),
        more,
        spoken: sound
          ? t('The episode is on its way…')
          : t('The video is on its way…'),
      };
    }
  }
}
