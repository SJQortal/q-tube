// How long until a video can start: what the loading screen counts down (components/QdnLoader.tsx).
// A node that streams says how many of the pieces that a player needs first are there (Qortal Core,
// localStartChunkCount). How many are missing, and how long none came, says about how long that takes.
// It is a guess: most starts are quick, and some wait long for one piece. So the seconds only ever go
// down, slower when it takes longer, and when that is no use any more it says how many pieces are here.
// Any other node starts a video only when it has all of it: there it is how much of the file is here
// (wholeWait).
// Pure, so it can be tested on its own.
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

/** One countdown to a number of pieces: what is shown never goes up, and the bar never back. */
class Countdown {
  private counts: { at: number; have: number }[] = [];
  private cameAt = 0;
  /** Milliseconds for one piece, as it was when the last one came. */
  private each = 0;
  private readonly isStart: boolean;
  /** What is shown (ms), and what it began with. */
  private shown = 0;
  private atFirst = 0;
  private shownAt = 0;
  /** It takes much longer than was shown: no number any more. */
  private isLate = false;
  /** So many came while it counted. */
  came = 0;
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
    this.run(now);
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

  get missing() {
    return Math.max(0, this.need - this.have);
  }

  /** Few are missing. */
  get isAlmost() {
    return this.missing <= Math.max(1, this.need / (this.isStart ? 5 : 10));
  }

  /** So many came that the pace says how long a wait for all of a file takes. */
  get isKnown() {
    return this.came >= Math.min(ENOUGH_SEEN, Math.max(3, this.need / 4));
  }

  /** How long it takes from now on, as far as the pieces tell (ms). */
  private rest(now: number): number {
    if (!this.missing) return OPENING;
    const paced = this.missing * this.each;
    const silent = now - this.cameAt;
    if (!this.isStart) return REST_IS_SLOWER * paced + 2 * silent + OPENING;
    const usual =
      USUAL_REST *
      this.missing ** MISSING_COUNTS *
      (1 + silent / 1000) ** SILENCE_COUNTS;
    return paced ** PACE_COUNTS * usual ** (1 - PACE_COUNTS) + OPENING;
  }

  /**
   * Lets what is shown run on to now. From the first look at it on it only goes down: faster than the
   * clock when it is sooner, and slower when it is later.
   */
  private run(now: number) {
    if (!this.shownAt) return;
    for (;;) {
      const rest = this.rest(this.shownAt);
      if (
        this.missing &&
        (this.shown < LEAST || rest > LONGEST_SECOND * this.shown)
      )
        this.isLate = true;
      const step = Math.min(250, now - this.shownAt);
      if (step <= 0) return;
      const over = this.shown - rest;
      const pace =
        over > 0 || !this.missing
          ? 1 + Math.max(0, over) / CATCH_UP
          : this.shown / rest;
      this.shown = Math.max(0, this.shown - step * pace);
      this.shownAt += step;
    }
  }

  /** The seconds to show, `atMost` as many (ms) at first; null when it is too late for that. */
  seconds(now: number, atMost = Infinity): number | null {
    if (!this.shownAt) {
      this.shownAt = now;
      this.shown = this.atFirst = Math.min(atMost, this.rest(now));
    }
    this.run(now);
    return this.isLate ? null : Math.ceil(this.shown / 1000);
  }

  /** How much of the wait is over, 0-1. */
  passed(now: number) {
    this.run(now);
    // A little behind the seconds: it still moves when these were too few.
    return this.atFirst ? 1 - (this.shown / this.atFirst) ** 0.7 : 0;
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
  /** That is the time, not the share of the pieces that are here. */
  timed: boolean;
  /** Seconds to the start, 0 once it is due; null when nobody can tell. Never more than before within a wait. */
  seconds: number | null;
  /** How much of the file is here, instead of the seconds: on a node that does not stream. */
  percent: number | null;
  /** Pieces, when all of them are needed, or once it is later than the seconds said. */
  have: number | null;
  need: number | null;
  /** No seconds any more, but few pieces are missing. */
  almost: boolean;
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
  /** It starts further in, 0-1 of its length: the node sends that once the download is there. */
  from?: number;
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
}): number {
  const at = p.startAt ?? 0;
  if (at <= (p.startExact ? 0 : 5)) return 0;
  return p.length ? Math.min(1, at / p.length) : 1;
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
  private toStart: Countdown | null = null;
  private toPlace: Countdown | null = null;
  private toEnd: Countdown | null = null;
  private from = 0;
  private progress = 0;
  /** The seconds to the start that were said last (ms). */
  private said = Infinity;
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
      this.toStart = this.toPlace = this.toEnd = null;
      this.progress = 0;
      this.said = Infinity;
      this.firstAt = this.cameAt = now;
      this.foundAt = 0;
    }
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
    this.toEnd ??= new Countdown(this.emptyAt);
    this.toEnd.note(have, total, now, StartClock.pace);
    if (this.toEnd.pace) StartClock.pace = this.toEnd.pace;
    if (this.from) {
      this.toPlace ??= new Countdown(this.emptyAt);
      const place = Math.min(total, Math.ceil(this.from * total) + BEYOND);
      this.toPlace.note(have, place, now, StartClock.pace);
    }
    const { localStartChunkCount: some, totalStartChunkCount: enough } = s;
    if (some === undefined || !enough) return;
    this.toStart ??= new Countdown(this.emptyAt, true);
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

  read(now: number, { whole = false, from = 0 }: WaitFor = {}): StartWait {
    const s = this.s;
    if (from !== this.from) {
      // Further in is another wait. (Not so far is the same one: the length of the video became known.)
      if (from > this.from) this.toPlace = null;
      this.from = from;
    }
    if (now - this.lookedAt > LOOKED_AWAY) this.looksFrom = now;
    this.lookedAt = now;
    // The bar as it was, while the node says nothing of the start.
    const before =
      this.progress && !whole && !from
        ? { progress: this.progress, timed: true }
        : {};
    if (!s || now - this.notedAt > LONG_SILENCE)
      return wait('connect', this.isWatched(now) ? before : {});
    const isFurther = !whole && from > 0;
    const atPlace =
      this.toPlace != null && this.toPlace.have >= this.toPlace.need;
    if (s.status === 'READY' || (canStart(s) && !whole && (!from || atPlace)))
      return wait('ready', { progress: 1 });
    if (TOGETHER.includes(s.status)) return wait('build', { progress: 1 });
    if (s.status === 'BUILD_FAILED') return wait('broken');
    if (s.status === 'BLOCKED') return wait('blocked');

    const total = s.totalChunkCount ?? 0;
    const have = s.localChunkCount ?? 0;
    const { toStart, toPlace, toEnd } = this;
    // One piece is only the list of the others, which a node often has of a video it never fetched.
    const isComing = have > Math.max(1, this.first ?? 0);
    const stuck =
      isComing && have < total && now - this.cameAt > STUCK
        ? ({
            phase: 'stuck',
            seconds: null,
            almost: false,
            unusual: s.status === 'MISSING_DATA',
          } as const)
        : null;
    if (isFurther && this.streams && toPlace && isComing) {
      const { need } = toPlace;
      return wait('whole', {
        have,
        need,
        progress: Math.min(1, have / need),
        seconds: toPlace.isKnown ? toPlace.seconds(now) : null,
        almost: toPlace.isAlmost,
        ...stuck,
      });
    }
    // The count of all may have one more: the list of them.
    const needsAll = toStart != null && total > 0 && toStart.need >= total - 1;
    if (isComing && toStart && !needsAll && !whole && s.streamable === false) {
      const seconds = this.say(toStart, now);
      return wait('start', {
        progress: this.goOn(Math.min(0.97, toStart.passed(now))),
        timed: true,
        seconds,
        ...((seconds == null || stuck) && {
          have: toStart.have,
          need: toStart.need,
        }),
        almost: toStart.isAlmost,
        ...stuck,
      });
    }
    const isAll =
      whole || needsAll || (!this.streams && this.answers >= ANSWERS);
    if (isAll && toEnd && have > 1) {
      return wait('whole', {
        have,
        need: total,
        progress: whole ? have / total : this.goOn(have / total),
        seconds: !toEnd.isKnown
          ? null
          : whole
            ? toEnd.seconds(now)
            : this.say(toEnd, now),
        almost: toEnd.isAlmost,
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

  /** The seconds to the start: never more than those said before, and none once it was too late for them. */
  private say(count: Countdown, now: number): number | null {
    const seconds = count.seconds(now, this.said);
    this.said = (seconds ?? 0) * 1000;
    return seconds;
  }

  /** The bar on the way to the start. */
  private goOn(progress: number): number {
    return (this.progress = Math.max(this.progress, progress));
  }
}

/** Instead of a wait, when there is nothing to wait for. */
export const NOT_ON_NETWORK =
  'This video is not on the network (it may have been removed).';

/** "8 s", "3 min", "2 h": in two parts, as the number is drawn larger. */
export function inTime(seconds: number): [string, string] {
  if (seconds < 100) return [String(seconds), 's'];
  const minutes = Math.round(seconds / 60);
  if (minutes < 100) return [String(minutes), 'min'];
  return [String(Math.round(minutes / 60)), 'h'];
}

const count = (n: number | null) => (n ?? 0).toLocaleString();

/** The wait in words. `auto`: it plays by itself then. `fetching`: the words for that on a node that does not stream. */
export function waitWords(
  w: StartWait,
  auto = true,
  fetching = 'Fetching from the Qortal network'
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
  const have = count(Math.min(w.have ?? 0, w.need ?? 0));
  const need = count(w.need);
  const pieces = isCounted ? `${have} of ${need} pieces` : null;
  const say = (
    line: string,
    more: string | null = pieces
  ): ReturnType<typeof waitWords> => ({
    time: w.percent != null ? [String(w.percent), '%'] : null,
    line,
    sentence: line,
    more,
    spoken: line,
  });
  switch (w.phase) {
    case 'connect':
      return say('Contacting your node…');
    case 'search':
      return w.unusual
        ? say('Still looking for the video…', 'Nobody who has it answered yet')
        : say('Looking for the video…');
    case 'found':
      return w.unusual
        ? say(
            'Waiting for the beginning…',
            'Nobody has sent its first piece yet'
          )
        : say('Found it, the video is coming…');
    case 'fetch':
      return say(fetching);
    case 'stuck':
      return say(
        w.unusual
          ? 'Some pieces are missing on the network — still trying…'
          : 'Waiting for more pieces…'
      );
    case 'build':
      return say('Preparing the video…');
    case 'broken':
      return say(
        'Your node could not put the video together.',
        'It tries again in a few minutes'
      );
    case 'blocked':
      return say('Your node blocks this channel.');
    case 'ready':
      return say(auto ? 'Starting…' : 'Ready…');
    default: {
      const more =
        isCounted && w.unusual
          ? `It needs all pieces first · ${have} of ${need} pieces`
          : pieces;
      if (w.seconds == null)
        return say(
          w.almost
            ? 'Almost there…'
            : w.phase === 'start'
              ? 'Waiting for more of the beginning…'
              : 'Fetching the video…',
          more
        );
      if (!w.seconds) return say('Any moment now…');
      const time = inTime(w.seconds);
      return {
        time,
        line: auto ? 'until it starts' : 'until it is ready',
        sentence: auto
          ? `Starts in about ${time.join(' ')}`
          : `Ready in about ${time.join(' ')}`,
        more,
        spoken: 'The video is on its way…',
      };
    }
  }
}
