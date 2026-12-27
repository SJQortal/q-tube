// How long until a video can start: what the loading screen counts down (components/QdnLoader.tsx).
// A node that streams says how many of the pieces that a player needs first are there (Qortal Core,
// localStartChunkCount). From the pace of the pieces follows how long that takes. Any other node
// starts a video only when it has all of it: there it is how much of the file is here (wholeWait).
// Pure, so it can be tested on its own.
import { canStart, TOGETHER } from './streaming.ts';
import type { ResourceStatus } from './types';

/** Until something is measured: pieces (512 KB) a second that a node usually gets. */
const USUAL_PACE = 3;
/** So many pieces the usual pace counts as, next to those that came. */
const USUAL_WEIGHT = 1;
/**
 * From the first piece of the start to the last one, whatever their number: the first ones come
 * quickly, the last one from whoever takes longest. So the pace alone says far too little.
 */
const USUAL_START = 16_000;
/** So much the pace counts next to that (0-1). Both from recorded starts, off by the least with these. */
const PACE_COUNTS = 0.35;
/** Only the last while tells how fast it is now. */
const LOOK_BACK = 20_000;
/** From the last piece to the first picture. */
const OPENING = 800;
/** Nobody sent anything for so long: no telling when it goes on. */
const STUCK = 12_000;
/** None of the pieces for the start came for so long: the seconds would only be a guess. */
const PAUSE = 6000;
/** Long for finding somebody who has the video. */
const LONG_SEARCH = 20_000;
/** Pieces come for so long, but not the first one of the video. */
const LONG_FOUND = 10_000;
/** No answer for so long: the node is away, or the video is opened again later. */
const LONG_SILENCE = 15_000;
/** A node that streams says so by its third answer. */
const ANSWERS = 3;
/** Pieces that a player needs beyond the place where it starts. */
const BEYOND = 6;

/** One countdown to a number of pieces. */
class Countdown {
  private counts: { at: number; have: number }[] = [];
  private from = 0;
  private endsAt = 0;
  private cameAt = 0;
  /** Milliseconds for one piece, as it was when the last one came. */
  private each = 0;
  private readonly isStart: boolean;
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

  /** Until the missing ones are there, at this pace. */
  private missing(pace: number): number {
    const missing = Math.max(0, this.need - this.have);
    const paced = missing * this.each;
    if (!this.isStart || !paced) return paced;
    const usual =
      USUAL_START *
      (missing / this.need) ** 0.4 *
      Math.min(1, USUAL_PACE / pace) ** 0.5;
    return paced ** PACE_COUNTS * usual ** (1 - PACE_COUNTS);
  }

  /** `pace`: pieces a second, as far as known from before. */
  note(have: number, need: number, now: number, pace: number) {
    const isFirst = !this.endsAt;
    const last = this.have;
    const isNew = isFirst || have > last;
    const isAfterPause = isNew && this.isPaused(now);
    const isOther = isNew || need !== this.need;
    if (isFirst) this.from = now;
    else this.came += Math.max(0, have - last);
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
    // Nor does a while without a piece: it counts on then, up to a pause.
    if (isNew || !this.came)
      this.each = ((took + USUAL_WEIGHT / pace) / (came + USUAL_WEIGHT)) * 1000;
    const left = this.missing(pace) + OPENING;
    // A little longer than it shows: it counts on, and the last second takes longer. Only for much
    // longer it goes up, and never while nothing happens.
    const shown = this.left(now);
    this.endsAt =
      now +
      (isFirst || isAfterPause || (isOther && left > shown * 1.2 + 2000)
        ? left
        : Math.min(left, shown));
    // Measured anew only while pieces come: a pause says nothing of the next video.
    if (have > last && came >= 4 && took >= 3) this.pace = came / took;
  }

  left(now: number) {
    return Math.max(0, this.endsAt - now);
  }

  /** Longer without a piece than it usually takes. */
  isPaused(now: number) {
    return (
      this.endsAt > 0 &&
      now - this.cameAt > Math.min(STUCK, Math.max(PAUSE, 3 * this.each))
    );
  }

  /** How much of the wait is over, 0-1. */
  passed(now: number) {
    const passed = now - this.from;
    return passed / (passed + Math.max(300, this.left(now)));
  }
}

export interface StartWait {
  /**
   * `connect`: the node has not answered yet. `search`: nobody has sent a piece since. `found`:
   * pieces come, but not the first one, which tells how many it needs. `start`: the first seconds
   * come (without `seconds` while none of their pieces do). `whole`: it only starts with all of it,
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
  /** 0-1 on the way to the start, null while that is open. */
  progress: number | null;
  /** Seconds to the start, 0 once it is due; null when nobody can tell. */
  seconds: number | null;
  /** How much of the file is here, instead of the seconds: on a node that does not stream. */
  percent: number | null;
  /** Pieces, when all of them are needed, or while those for the start are awaited. */
  have: number | null;
  need: number | null;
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
  seconds: null,
  percent: null,
  have: null,
  need: null,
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

  static forgetPace() {
    StartClock.pace = USUAL_PACE;
  }

  note(s: ResourceStatus, now: number) {
    // Opened again later: another wait.
    if (now - this.notedAt > LONG_SILENCE) {
      this.first = this.emptyAt = null;
      this.toStart = this.toPlace = this.toEnd = null;
      this.progress = 0;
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
      this.from = from;
      this.toPlace = null;
    }
    if (!s || now - this.notedAt > LONG_SILENCE) return wait('connect');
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
    const pieces = total && have ? { have, need: total } : {};
    // One piece is only the list of the others, which a node often has of a video it never fetched.
    const isComing = have > Math.max(1, this.first ?? 0);
    if (isComing && have < total && now - this.cameAt > STUCK)
      return wait('stuck', {
        ...pieces,
        unusual: s.status === 'MISSING_DATA',
      });
    if (isFurther && this.streams && this.toPlace && isComing) {
      const { need, came } = this.toPlace;
      return wait('whole', {
        have,
        need,
        progress: Math.min(1, have / need),
        seconds: came < 3 ? null : Math.ceil(this.toPlace.left(now) / 1000),
      });
    }
    // The count of all may have one more: the list of them.
    const needsAll =
      this.toStart != null && total > 0 && this.toStart.need >= total - 1;
    if (
      isComing &&
      this.toStart &&
      !needsAll &&
      !whole &&
      s.streamable === false
    ) {
      this.progress = Math.max(
        this.progress,
        Math.min(0.97, this.toStart.passed(now))
      );
      const { have, need } = this.toStart;
      return wait('start', {
        progress: this.progress,
        ...(this.toStart.isPaused(now)
          ? { have, need }
          : { seconds: Math.ceil(this.toStart.left(now) / 1000) }),
      });
    }
    const isAll =
      whole || needsAll || (!this.streams && this.answers >= ANSWERS);
    if (isAll && this.toEnd && have > 1) {
      return wait('whole', {
        ...pieces,
        progress: have / total,
        // This long a wait is only told from what was seen.
        seconds:
          this.toEnd.came < 3 ? null : Math.ceil(this.toEnd.left(now) / 1000),
        unusual: this.streams && !whole,
      });
    }
    return isComing
      ? wait('found', {
          unusual: this.streams && now - this.foundAt > LONG_FOUND,
        })
      : wait('search', { unusual: now - this.firstAt > LONG_SEARCH });
  }
}

/** Instead of a wait, when there is nothing to wait for. */
export const NOT_ON_NETWORK =
  'This video is not on the network (it may have been removed).';
export const SOUND_NOT_ON_NETWORK =
  'This episode is not on the network (it may have been removed).';

/** "8 s", "3 min", "2 h": in two parts, as the number is drawn larger. */
export function inTime(seconds: number): [string, string] {
  if (seconds < 100) return [String(seconds), 's'];
  const minutes = Math.round(seconds / 60);
  if (minutes < 100) return [String(minutes), 'min'];
  return [String(Math.round(minutes / 60)), 'h'];
}

const count = (n: number) => n.toLocaleString();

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
  const pieces =
    w.have != null && w.need != null
      ? `${count(Math.min(w.have, w.need))} of ${count(w.need)} pieces`
      : null;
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
      if (w.seconds == null)
        return say(
          w.phase === 'start'
            ? 'Waiting for more of the beginning…'
            : 'Fetching the video…'
        );
      if (!w.seconds) return say('Any moment now…');
      const time = inTime(w.seconds);
      return {
        time,
        line: auto ? 'until it starts' : 'until it is ready',
        sentence: `${auto ? 'Starts' : 'Ready'} in about ${time[0]} ${time[1]}`,
        more:
          pieces && w.unusual
            ? `It needs all pieces first · ${pieces}`
            : pieces,
        spoken: 'The video is on its way…',
      };
    }
  }
}
