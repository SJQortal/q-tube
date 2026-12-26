// The countdown to the start of a video (src/qt/lib/startWait.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-start-wait.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  inTime,
  StartClock,
  startsFrom,
  waitWords,
  wholeWait,
} from '../src/qt/lib/startWait.ts';

beforeEach(() => StartClock.forgetPace());

const T = 1_700_000_000_000;
const streamed = (some, enough, have = some, total = 2000) => ({
  status: 'DOWNLOADING',
  streamable: false,
  localChunkCount: have,
  totalChunkCount: total,
  ...(enough
    ? { localStartChunkCount: some, totalStartChunkCount: enough }
    : {}),
});
const plain = (have, total, status = 'DOWNLOADING') => ({
  status,
  localChunkCount: have,
  totalChunkCount: total,
});

/**
 * Plays a download: `answer(second)` is what the node says then, asked every `every` ms, and the
 * screen is read four times a second. Gives what was shown, [second, seconds left, progress, phase].
 */
function watch(answer, until, every = 700, clock = new StartClock()) {
  const shown = [];
  for (let ms = 0; ms <= until * 1000; ms += 50) {
    if (ms % every === 0) clock.note(answer(ms / 1000), T + ms);
    if (ms % 250 === 0) {
      const w = clock.read(T + ms);
      shown.push({ at: ms / 1000, ...w });
    }
  }
  return shown;
}

test('counts down to the start, and is close to right all the way', () => {
  // Asked again after 0.7 s, and an answer takes a while itself
  for (const [pace, every] of [
    [1, 700],
    [3, 700],
    [12, 700],
    [1, 1200],
    [2, 900],
    [2, 1700],
  ]) {
    StartClock.forgetPace();
    // 14 pieces, the first one after 1 s
    const have = (s) =>
      Math.max(0, Math.min(14, Math.floor((s - 1) * pace) + 1));
    const done = 1 + 13 / pace;
    const shown = watch(
      (s) => (s < 1 ? streamed(0) : streamed(have(s), 14)),
      done,
      every
    );
    const counted = shown.filter((w) => w.phase === 'start');
    assert.ok(counted.length >= 2);
    for (const [i, w] of counted.entries()) {
      if (i) {
        assert.ok(
          w.seconds <= counted[i - 1].seconds ||
            w.seconds - counted[i - 1].seconds >= 2,
          'never up for a little'
        );
        assert.ok(w.progress >= counted[i - 1].progress, 'never back');
      }
      // From half of the way on. More than it takes here, as the last pieces are seldom as quick as the others
      const over = w.seconds - (done + 0.8 - w.at);
      if (w.at > 1 + (done - 1) / 2)
        assert.ok(
          over <= 8 && over >= -2.5 - (done - w.at) * 0.6,
          `pace ${pace}: at ${w.at} s it said ${w.seconds}, right was ${done + 0.8 - w.at}`
        );
    }
    // Too short a wait for more at 3 or 12 a second
    assert.ok(
      counted.at(-1).progress > (pace > 2 ? 0.05 : 0.5),
      `pace ${pace}: ${counted.at(-1).progress}`
    );
    assert.ok(
      counted.at(-1).seconds <= 8,
      `pace ${pace}: ${counted.at(-1).seconds} s`
    );
  }
});

test('what the node says of the start is not mixed up with the whole file', () => {
  const clock = new StartClock();
  clock.note(streamed(0), T);
  assert.equal(clock.read(T).phase, 'search');
  clock.note(streamed(0, 0, 3), T + 700);
  assert.equal(clock.read(T + 700).phase, 'found');
  clock.note(streamed(3, 14, 40), T + 1400);
  const w = clock.read(T + 1400);
  assert.equal(w.phase, 'start');
  assert.ok(w.seconds > 5 && w.seconds <= 12, `${w.seconds} s`);
  assert.equal(w.have, null);
  assert.deepEqual(waitWords(w).time, [String(w.seconds), 's']);
  clock.note({ ...streamed(14, 0, 50), streamable: true }, T + 4000);
  assert.deepEqual(
    [clock.read(T + 4000).phase, clock.read(T + 4000).progress],
    ['ready', 1]
  );
});

test('a node that does not stream: all of it, in minutes', () => {
  // 600 pieces, 4 a second
  const shown = watch(
    (s) => plain(Math.min(600, Math.floor(s * 4)), 600),
    60,
    1500
  );
  assert.equal(shown[1].phase, 'search');
  assert.ok(shown.every((w) => w.phase !== 'start'));
  const last = shown.at(-1);
  assert.equal(last.phase, 'whole');
  assert.equal(last.have, 240);
  assert.ok(Math.abs(last.seconds - 90) < 10, `${last.seconds} s`);
  assert.equal(last.unusual, false);
  assert.deepEqual(waitWords(last).more, '240 of 600 pieces');
});

test('the first answers of a node that streams are no reason to count the whole file', () => {
  const clock = new StartClock();
  clock.note(plain(0, 2000), T - 1000);
  clock.note(plain(500, 2000), T);
  assert.equal(clock.read(T).phase, 'found');
  clock.note(streamed(3, 14, 501), T + 1000);
  assert.equal(clock.read(T + 1000).phase, 'start');
  // It started anew
  clock.note(plain(520, 2000), T + 2000);
  clock.note(plain(520, 2000), T + 3000);
  assert.equal(clock.read(T + 3000).phase, 'found');
});

test('a video that needs all of its pieces first says so', () => {
  const clock = new StartClock();
  clock.note(streamed(5, 200, 6, 201), T);
  clock.note(streamed(9, 200, 10, 201), T + 1000);
  const w = clock.read(T + 1000);
  assert.equal(w.phase, 'whole');
  assert.equal(w.unusual, true);
  assert.match(waitWords(w).more, /needs all pieces first · 10 of 201 pieces/);
});

test('one that broke off waits for all of it, although it could start', () => {
  const clock = new StartClock();
  const s = { ...plain(50, 100), streamable: true };
  clock.note(s, T);
  assert.equal(clock.read(T, { whole: true }).seconds, null);
  assert.equal(
    waitWords(clock.read(T, { whole: true })).line,
    'Fetching the video…'
  );
  clock.note({ ...s, localChunkCount: 54 }, T + 1000);
  assert.equal(clock.read(T + 1000).phase, 'ready');
  const w = clock.read(T + 1000, { whole: true });
  assert.equal(w.phase, 'whole');
  assert.equal(w.unusual, false);
  assert.ok(w.seconds > 5);
});

test('"missing" pieces are none while others still come', () => {
  const clock = new StartClock();
  clock.note(streamed(0), T - 1000);
  for (let i = 0; i < 5; i++)
    clock.note(
      { ...streamed(3 + i, 14, 200 + 4 * i), status: 'MISSING_DATA' },
      T + 1000 * i
    );
  assert.equal(clock.read(T + 4000).phase, 'start');
  for (let i = 5; i < 19; i++)
    clock.note(
      { ...streamed(7, 14, 216), status: 'MISSING_DATA' },
      T + 1000 * i
    );
  const w = clock.read(T + 18_000);
  assert.equal(w.phase, 'stuck');
  assert.equal(w.seconds, null);
  assert.equal(waitWords(w).more, '216 of 2,000 pieces');
  assert.match(waitWords(w).line, /^Some pieces are missing/);
  // Only the node can tell that: without its word they may just be slow
  clock.note(streamed(7, 14, 216), T + 18_500);
  assert.equal(waitWords(clock.read(T + 18_500)).line, 'Waiting for more pieces…');
  clock.note(streamed(8, 14, 217), T + 19_000);
  assert.equal(clock.read(T + 19_000).phase, 'start');
});

test('it says so when much more time is needed, and holds the last second for a little', () => {
  const clock = new StartClock();
  clock.note(streamed(9, 14), T - 300);
  clock.note(streamed(10, 14), T);
  const first = clock.read(T).seconds;
  assert.ok(first <= 7, `${first} s`);
  clock.note(streamed(13, 14), T + 1500);
  clock.note(streamed(13, 14), T + 2500);
  const held = clock.read(T + 3000);
  assert.ok(held.seconds < first - 1, `${held.seconds} s`);
  clock.note(streamed(13, 60), T + 3200); // It learned that it needs more
  assert.ok(clock.read(T + 3200).seconds > 5);
});

test('nothing came yet: no guess of an hour', () => {
  const clock = new StartClock();
  for (let i = 0; i < 9; i++) clock.note(streamed(5, 14, 30), T + 700 * i);
  assert.equal(
    clock.read(T + 5600).phase,
    'search',
    'these are from an earlier visit'
  );
  clock.note(streamed(6, 14, 31), T + 6300);
  const w = clock.read(T + 6300);
  assert.equal(w.phase, 'start');
  assert.ok(w.seconds <= 12, `${w.seconds} s`);
  const whole = new StartClock();
  for (let i = 0; i < 5; i++) whole.note(plain(240, 1100), T + 1500 * i);
  assert.deepEqual(
    [whole.read(T + 6000).phase, whole.read(T + 6000).seconds],
    ['whole', null]
  );
  assert.equal(waitWords(whole.read(T + 6000)).more, '240 of 1,100 pieces');
});

test('due: no zero seconds on the screen', () => {
  const clock = new StartClock();
  clock.note(streamed(12, 14), T - 100);
  clock.note(streamed(13, 14), T);
  const w = clock.read(T + 5000);
  assert.equal(w.seconds, 0);
  assert.equal(waitWords(w).time, null);
  assert.equal(waitWords(w).line, 'Any moment now…');
  assert.ok(w.progress <= 0.97);
});

test('the pace of the last video counts for the next one', () => {
  watch((s) => streamed(Math.floor(s * 20), 2000, Math.floor(s * 20), 4000), 5);
  const secondsFor40 = () => {
    const next = new StartClock();
    next.note(streamed(0), T - 100);
    next.note(streamed(2, 41), T);
    return next.read(T).seconds;
  };
  const quick = secondsFor40();
  assert.ok(quick <= 5, `${quick} s for 40 pieces at 20 a second`);
  StartClock.forgetPace();
  assert.ok(secondsFor40() >= 2 * quick);
});

test('pieces come, but not the first one: it does not say for ever that the video is coming', () => {
  const clock = new StartClock();
  clock.note(streamed(0), T);
  for (let s = 1; s <= 30; s++) {
    clock.note(streamed(0, 0, 2 + s), T + 1000 * s);
    const w = clock.read(T + 1000 * s);
    assert.equal(w.phase, 'found');
    assert.equal(w.unusual, s > 11, `after ${s} s`);
  }
  assert.equal(
    waitWords(clock.read(T + 30_000)).line,
    'Waiting for the beginning…'
  );
  clock.note(streamed(1, 14, 40), T + 31_000);
  assert.equal(clock.read(T + 31_000).phase, 'start');
});

test('a long search, no answer yet, and a video opened again later', () => {
  const clock = new StartClock();
  assert.equal(clock.read(T).phase, 'connect');
  for (let i = 0; i <= 25; i++) clock.note(streamed(0), T + 1000 * i);
  assert.equal(clock.read(T + 5000 + 20_000).unusual, true);
  const later = T + 600_000;
  assert.equal(clock.read(later).phase, 'connect');
  clock.note(streamed(2, 14, 899), later - 500);
  assert.equal(clock.read(later - 500).phase, 'search');
  clock.note(streamed(3, 14, 900), later);
  const w = clock.read(later);
  assert.equal(w.phase, 'start');
  assert.ok(w.progress < 0.3);
});

test('all there: it is put together', () => {
  const clock = new StartClock();
  clock.note(plain(100, 100, 'BUILDING'), T);
  assert.equal(clock.read(T).phase, 'build');
  clock.note({ status: 'READY' }, T + 1000);
  assert.equal(clock.read(T + 1000).phase, 'ready');
});

test('one that starts further in counts to that place', () => {
  assert.equal(startsFrom({ startAt: 4, length: 100 }), 0);
  assert.equal(startsFrom({ startAt: 4, startExact: true, length: 100 }), 0.04);
  assert.equal(startsFrom({ startAt: 50, length: 100 }), 0.5);
  assert.equal(startsFrom({ startAt: 50 }), 1);
  assert.equal(startsFrom({}), 0);
  const clock = new StartClock();
  const from = { from: 0.5 };
  clock.read(T, from);
  // 5 pieces a second, it could start from the first second on
  for (let i = 0; i <= 20; i++)
    clock.note({ ...plain(5 * i, 200), streamable: i > 2 }, T + 1000 * i);
  const w = clock.read(T + 20_000, from);
  assert.deepEqual([w.phase, w.have, w.need], ['whole', 100, 106]);
  assert.ok(w.seconds >= 1 && w.seconds <= 3, `${w.seconds} s`);
  clock.note({ ...plain(106, 200), streamable: true }, T + 21_000);
  assert.equal(clock.read(T + 21_000, from).phase, 'ready');
  // A node that does not stream needs all of it all the same
  const older = new StartClock();
  older.read(T, from);
  for (let i = 0; i <= 5; i++) older.note(plain(5 * i, 200), T + 1000 * i);
  assert.equal(older.read(T + 5000, from).need, 200);
});

test('only the list of the pieces is there: nobody has sent the video', () => {
  const clock = new StartClock();
  for (let i = 0; i < 25; i++)
    clock.note(
      { ...plain(1, 401, 'PUBLISHED'), streamable: false },
      T + 1000 * i
    );
  assert.equal(clock.read(T + 24_000).phase, 'search');
  assert.equal(clock.read(T + 24_000).unusual, true);
});

test('a pause of one video says nothing of the next one', () => {
  const clock = new StartClock();
  for (let i = 0; i <= 10; i++) clock.note(streamed(0, 0, 4 * i), T + 1000 * i);
  for (let i = 1; i < 600; i++)
    clock.note(streamed(0, 0, 40), T + 10_000 + 1000 * i);
  const secondsOfNext = () => {
    const next = new StartClock();
    next.note(streamed(0), T);
    next.note(streamed(2, 14), T + 700);
    return next.read(T + 700).seconds;
  };
  const after = secondsOfNext();
  StartClock.forgetPace();
  assert.ok(after <= secondsOfNext(), `${after} s`);
});

test('a last piece that is late: it counts down once', () => {
  const clock = new StartClock();
  for (let i = 0; i <= 13; i++) clock.note(streamed(i, 14), T + 300 * i);
  const words = [];
  for (let ms = 4000; ms < 14_000; ms += 100) {
    if (ms % 1700 === 0) clock.note(streamed(13, 14), T + ms);
    const { line, time } = waitWords(clock.read(T + ms));
    const said = time ? time.join(' ') : line;
    if (said !== words.at(-1)) words.push(said);
  }
  const numbers = words.map((w) => parseInt(w)).filter((n) => n >= 0);
  assert.ok(numbers.length && numbers.length <= 5, words.join(' > '));
  assert.ok(numbers.every((n, i) => !i || n < numbers[i - 1]));
});

test('the pieces for the start stay away while others come: no number then, nor one that jumps', () => {
  // As a film came in: [second, pieces for the start, all pieces]
  const film = [
    [9.9, 3, 7],
    [12, 3, 10],
    [18, 3, 11],
    [24, 3, 14],
    [25.8, 4, 15],
    [28.8, 5, 20],
    [29, 6, 23],
    [29.9, 7, 26],
    [37, 7, 27],
    [44, 7, 30],
    [50, 7, 35],
    [56, 7, 45],
    [64, 7, 55],
    [72.4, 8, 59],
  ];
  const clock = new StartClock();
  clock.note(streamed(0), T);
  const said = [];
  for (let s = 9.9; s < 74; s = Math.round((s + 0.7) * 10) / 10) {
    const [, some, have] = film.findLast(([at]) => at <= s);
    clock.note(streamed(some, 14, have), T + 1000 * s);
    said.push({ at: s, ...clock.read(T + 1000 * s) });
  }
  const numbers = (from, to) =>
    said.filter((w) => w.at > from && w.at < to).map((w) => w.seconds);
  assert.ok(numbers(9, 12).every((n) => n > 0));
  assert.deepEqual(new Set(numbers(17, 25.8)), new Set([null]));
  const waiting = said.find((w) => w.at > 40);
  assert.equal(waiting.phase, 'start');
  assert.equal(waitWords(waiting).line, 'Waiting for more of the beginning…');
  assert.equal(waitWords(waiting).more, '7 of 14 pieces');
  assert.deepEqual(new Set(numbers(43, 72.4)), new Set([null]));
  // It goes on slowly: not a few seconds as before that
  assert.ok(said.at(-1).seconds >= 20, `${said.at(-1).seconds} s`);
  // How often the number went up
  const ups = said.filter(
    (w, i) =>
      i && said[i - 1].seconds != null && w.seconds > said[i - 1].seconds
  );
  assert.ok(ups.length <= 1, JSON.stringify(ups.map((w) => [w.at, w.seconds])));
  assert.ok(
    said.every((w, i) => !i || w.progress >= said[i - 1].progress),
    'never back'
  );
});

test('a failed build and a blocked channel are no missing pieces', () => {
  const clock = new StartClock();
  for (let i = 0; i < 30; i++)
    clock.note(
      plain(60, 60, i < 5 ? 'DOWNLOADING' : 'BUILD_FAILED'),
      T + 1000 * i
    );
  assert.equal(clock.read(T + 29_000).phase, 'broken');
  clock.note(plain(0, 60, 'BLOCKED'), T + 30_000);
  assert.equal(clock.read(T + 30_000).phase, 'blocked');
});

test('one that does not play by itself is ready then, it does not start', () => {
  const clock = new StartClock();
  clock.note(streamed(3, 14), T);
  clock.note(streamed(5, 14), T + 700);
  assert.match(
    waitWords(clock.read(T + 700), false).sentence,
    /^Ready in about/
  );
});

test('a node that does not stream: how much of the file is here, no seconds', () => {
  const words = (s) => {
    const { time, line, more } = waitWords(wholeWait(s));
    return [time?.join('') ?? null, line, more];
  };
  assert.deepEqual(words(null), [null, 'Contacting your node…', null]);
  assert.deepEqual(words(plain(0, 461, 'PUBLISHED')), [
    '0%',
    'Fetching from the Qortal network',
    '0 of 461 pieces',
  ]);
  assert.deepEqual(words(plain(230, 461)), [
    '49%',
    'Fetching from the Qortal network',
    '230 of 461 pieces',
  ]);
  // It does not know yet of how many pieces it is
  assert.deepEqual(words({ status: 'PUBLISHED' }), [
    null,
    'Fetching from the Qortal network',
    null,
  ]);
  for (const status of ['DOWNLOADED', 'BUILDING', 'BUILT', 'READY']) {
    assert.deepEqual(words(plain(461, 461, status)), [
      null,
      'Preparing the video…',
      null,
    ]);
    assert.equal(wholeWait(plain(461, 461, status)).progress, 1);
  }
});

test('a node that does not stream, and pieces that nobody has', () => {
  const w = wholeWait({ ...plain(300, 461, 'MISSING_DATA'), percentLoaded: 65.1 });
  assert.equal(w.phase, 'stuck');
  assert.equal(w.percent, 65);
  assert.match(waitWords(w).line, /^Some pieces are missing/);
  assert.equal(waitWords(w).more, null);
  assert.equal(wholeWait(plain(0, 0, 'MISSING_DATA')).percent, null);
  // Only a share, and no pieces
  const share = wholeWait({ status: 'DOWNLOADING', percentLoaded: 12.9 });
  assert.deepEqual([share.phase, share.percent, share.need], ['fetch', 12, null]);
  assert.equal(waitWords(share, true, 'Fetching the trailer…').line, 'Fetching the trailer…');
});

test('a node that streams tells no share of the file', () => {
  const clock = new StartClock();
  clock.note(streamed(3, 14), T);
  clock.note(streamed(5, 14), T + 700);
  assert.equal(clock.read(T + 700).percent, null);
  assert.equal(clock.last.localStartChunkCount, 5);
});

test('times in words', () => {
  assert.deepEqual(
    [5, 99, 100, 170, 5900, 6100].map((s) => inTime(s).join(' ')),
    ['5 s', '99 s', '2 min', '3 min', '98 min', '2 h']
  );
});
