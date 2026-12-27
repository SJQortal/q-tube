// The countdown to the start of a video (src/qt/lib/startWait.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-start-wait.mjs
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  inTime,
  shortWait,
  StartClock,
  startsFrom,
  waitWords,
  wholeWait,
} from '../src/qt/lib/startWait.ts';
import { RECORDED_STARTS } from './recorded-starts.mjs';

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
 * `waitFor` can be a function of the second as well.
 */
function watch(
  answer,
  until,
  every = 700,
  clock = new StartClock(),
  waitFor = {}
) {
  const shown = [];
  for (let ms = 0; ms <= until * 1000; ms += 50) {
    if (ms % every === 0) clock.note(answer(ms / 1000), T + ms);
    if (ms % 250 === 0) {
      const w = clock.read(
        T + ms,
        typeof waitFor === 'function' ? waitFor(ms / 1000) : waitFor
      );
      shown.push({ at: ms / 1000, ...w });
    }
  }
  return shown;
}

/** What nobody may see within one wait. `backToNumbers`: a number may come back when pieces do. */
function goesOneWay(shown, name, backToNumbers = false) {
  let least = Infinity;
  let wasWords = false;
  let almost = 0;
  let bar = 0;
  for (const w of shown) {
    if (w.phase === 'ready' || w.phase === 'build') break;
    if (waitWords(w).line === 'Almost there…') almost++;
    // Four looks a second
    assert.ok(almost <= 34, `${name}: "Almost there" for ${almost / 4} s`);
    assert.ok(
      w.seconds == null || !almost,
      `${name}: at ${w.at} s a number after "Almost there"`
    );
    if (w.seconds == null) wasWords ||= least < Infinity;
    else {
      assert.ok(
        w.seconds <= least,
        `${name}: at ${w.at} s up from ${least} to ${w.seconds}`
      );
      assert.ok(
        backToNumbers || !wasWords,
        `${name}: at ${w.at} s a number after words`
      );
      least = w.seconds;
    }
    assert.ok(
      (w.progress ?? 0) >= bar,
      `${name}: at ${w.at} s the bar went back from ${bar} to ${w.progress}`
    );
    bar = w.progress ?? 0;
  }
}

/** What the screen says, each once: "seconds" for a number, words with their pieces. */
function saidOf(shown) {
  const said = [];
  for (const w of shown) {
    const { time, line, more } = waitWords(w);
    const words = time ? 'seconds' : [line, more].filter(Boolean).join(' ');
    if (words !== said.at(-1)) said.push(words);
  }
  return said;
}

/** A recorded download, as the node tells of it when the first `need` pieces are enough to start. */
function recorded({ total, first, others }, need) {
  const all = [...first, ...others];
  const come = (list, s) => list.filter((at) => at <= s).length;
  const start = first.slice(0, need);
  return {
    began: first[0],
    starts: Math.max(...start),
    answer: (s) => {
      const some = come(start, s);
      return {
        status: 'DOWNLOADING',
        localChunkCount: 1 + come(all, s),
        totalChunkCount: total,
        streamable: some === need,
        ...(some < need &&
          first[0] <= s && {
            localStartChunkCount: some,
            totalStartChunkCount: need,
          }),
      };
    },
  };
}

test('recorded starts: the number never goes up, and gives way to words when it is too late', () => {
  const late = [];
  let moments = 0;
  let numbers = 0;
  let low = 0;
  let atEnd = 0;
  for (const [i, download] of RECORDED_STARTS.entries())
    for (const need of [2, 3, 6, 10, 14]) {
      const name = `recording ${i}, ${need} pieces`;
      StartClock.forgetPace();
      const { answer, began, starts } = recorded(download, need);
      const shown = watch(answer, starts + 1, 750).filter((w) => w.at >= began);
      goesOneWay(shown, name);
      const opens = shown.find((w) => w.phase === 'ready').at;
      let since = began;
      for (const [k, w] of shown.entries()) {
        if (w.at >= opens) break;
        const left = opens + 0.8 - w.at;
        moments++;
        if (w.progress >= 0.9) atEnd++;
        if (w.seconds == null) {
          // Without a number it says how many pieces are here
          if (w.phase === 'start')
            assert.match(waitWords(w).more, /^\d+ of \d+ pieces$/, name);
          continue;
        }
        numbers++;
        if (starts < 15) late.push(left - w.seconds);
        if (w.seconds <= 2 && left > 5) low++;
        if (w.seconds !== shown[k - 1]?.seconds) since = w.at;
        assert.ok(w.at - since <= 4, `${name}: ${w.seconds} s stood there`);
      }
    }
  assert.ok(numbers > moments / 5, `a number in ${numbers} of ${moments}`);
  assert.equal(low, 0, 'about to start, and more than 5 s left');
  // The quick ones: no later than it said, and not much sooner
  late.sort((a, b) => a - b);
  assert.ok(late[Math.floor(late.length * 0.75)] <= 1, 'too few seconds');
  assert.ok(late[Math.floor(late.length / 4)] >= -10, 'far too many seconds');
  assert.ok(atEnd < moments / 10, 'the bar stood at its end');
});

test('one piece comes after a pause, and then another: the seconds do not start anew', () => {
  // 6 pieces are needed: four come at once, the last two after 9 and 18 s
  const have = (s) => (s < 1 ? 0 : s < 10 ? 4 : s < 19 ? 5 : 6);
  const shown = watch(
    (s) => ({ ...streamed(have(s), 6), streamable: have(s) === 6 }),
    20
  );
  goesOneWay(shown, 'late pieces');
  assert.deepEqual(saidOf(shown), [
    'Looking for the video…',
    'seconds',
    'Waiting for more of the beginning… 4 of 6 pieces',
    'Almost there… 5 of 6 pieces',
    'Waiting for the last piece… 5 of 6 pieces',
    'Starting…',
  ]);
});

test('the last piece does not come, although others do: "Almost there" for some seconds only', () => {
  const shown = watch(
    (s) => streamed(Math.min(5, Math.floor(2 * s)), 6, Math.floor(2 * s)),
    60
  );
  goesOneWay(shown, 'no last piece');
  assert.deepEqual(saidOf(shown).slice(-3), [
    'seconds',
    'Almost there… 5 of 6 pieces',
    'Waiting for the last piece… 5 of 6 pieces',
  ]);
  // Two are missing
  const two = watch(
    (s) => streamed(Math.min(12, Math.floor(2 * s)), 14, Math.floor(2 * s)),
    60
  );
  goesOneWay(two, 'no last two');
  assert.equal(
    saidOf(two).at(-1),
    'Waiting for the last pieces… 12 of 14 pieces'
  );
});

test('recorded starts of a video that goes on further in: its first pieces are waited for as well', () => {
  let moments = 0;
  let numbers = 0;
  for (const [i, download] of RECORDED_STARTS.entries())
    for (const need of [3, 6, 10])
      for (const pieces of [8, 14, 20]) {
        // At this many pieces of any kind. (More of them are not recorded.)
        const name = `recording ${i}, ${need} pieces, place at ${pieces}`;
        const from = (pieces - 6.5) / download.total;
        StartClock.forgetPace();
        const { answer, starts } = recorded(download, need);
        const shown = watch(answer, starts + 20, 750, new StartClock(), {
          from,
        });
        goesOneWay(shown, name);
        const opens = shown.find((w) => w.phase === 'ready')?.at;
        if (opens == null) continue;
        for (const w of shown) {
          if (w.at >= opens) break;
          moments++;
          if (w.seconds == null) continue;
          numbers++;
          const left = opens + 0.8 - w.at;
          assert.ok(
            w.seconds > 2 || left <= 5,
            `${name}: ${w.seconds} s shown, ${left} s left`
          );
        }
        // All of its pieces are here: it names those that are missing
        const { have, need: of } = shown.findLast((w) => w.at < opens);
        assert.ok(have == null || have < of, `${name}: ${have} of ${of}`);
      }
  assert.ok(numbers > moments / 10, `a number in ${numbers} of ${moments}`);
});

test('further in, and one of the first pieces is late: it says so, not "17 of 17"', () => {
  // Four pieces a second, but the sixth of the start only after 40 s
  const shown = watch(
    (s) => {
      const have = Math.min(50, Math.floor(4 * s));
      const some = Math.min(5, have) + (s >= 40 ? 1 : 0);
      return { ...streamed(some, 6, have, 50), streamable: some === 6 };
    },
    42,
    700,
    new StartClock(),
    { from: 0.21 }
  );
  goesOneWay(shown, 'a late piece of the start');
  const said = saidOf(shown);
  assert.deepEqual(said.slice(-4), [
    'seconds',
    'Almost there… 5 of 6 pieces',
    'Waiting for the last piece… 5 of 6 pieces',
    'Starting…',
  ]);
  for (const w of shown) {
    if (w.phase === 'ready') break;
    assert.ok((w.progress ?? 0) < 0.9, `the bar at ${w.progress}`);
    assert.ok(w.seconds == null || w.seconds > 2 || w.at > 36);
    assert.equal(w.need != null && !w.timed, false, 'as many cells as ever');
  }
});

test('further in, and nobody sends the very first piece: not almost there', () => {
  const shown = watch(
    (s) => streamed(0, 0, Math.min(40, Math.floor(3 * s)), 100),
    30,
    700,
    new StartClock(),
    { from: 0.2 }
  );
  goesOneWay(shown, 'no first piece');
  const said = saidOf(shown);
  assert.ok(!said.some((x) => /Almost|Any moment/.test(x)), said.join(' > '));
  assert.ok(shown.every((w) => (w.progress ?? 0) < 0.9));
  const waiting = shown.find((w) => w.at === 15);
  assert.equal(waitWords(waiting).line, 'Waiting for the beginning…');
});

test('the place where it was left is read later: the same wait, and no higher number', () => {
  // 240 pieces, 5 in two seconds; it goes on at 30 %
  const answer = (s) =>
    streamed(Math.min(13, Math.floor(s * 0.7)), 14, Math.floor(2.5 * s), 240);
  const watchRead = (at) =>
    watch(answer, 40, 700, new StartClock(), (s) =>
      s < at ? { from: 0, unread: true } : { from: 0.3 }
    );
  // Read soon: no number before, as it would be the wrong one
  const soon = watchRead(5);
  goesOneWay(soon, 'read after 5 s');
  assert.ok(soon.every((w) => w.at >= 5 || w.seconds == null));
  assert.equal(
    waitWords(soon.find((w) => w.at === 4)).line,
    'Found it, the video is coming…'
  );
  assert.ok(soon.find((w) => w.at === 6).seconds > 20);
  // It gives up as soon as one that knew the place all along
  const slow = (s) =>
    streamed(0, 0, s < 12 ? Math.floor(3 * s) : 36 + (s - 12) / 4, 240);
  const words = [{ from: 0.3 }, null].map((waitFor) => {
    StartClock.forgetPace();
    const seen = watch(
      (s) => ({ ...slow(s), streamable: true }),
      60,
      700,
      new StartClock(),
      waitFor ?? ((s) => (s < 4 ? { from: 0, unread: true } : { from: 0.3 }))
    );
    return seen.find((w) => w.at > 12 && w.seconds == null).at;
  });
  assert.equal(words[1], words[0]);
  // Read late: it has counted already
  for (const at of [9, 12, 15]) {
    const late = watchRead(at);
    goesOneWay(late, `read after ${at} s`);
    assert.ok(late.some((w) => w.at < at && w.seconds != null));
    assert.equal(late.find((w) => w.at === 25).need, 78);
  }
  // Never read: the number is for the start then
  const never = watchRead(Infinity);
  goesOneWay(never, 'never read');
  assert.ok(never.some((w) => w.seconds != null));
  // It could start while the place is being looked up: not yet
  const clock = new StartClock();
  clock.note({ ...plain(50, 100), streamable: true }, T);
  assert.equal(clock.read(T, { unread: true }).phase, 'found');
  assert.notEqual(clock.read(T + 100, { from: 0.8 }).phase, 'ready');
  assert.equal(clock.read(T + 200).phase, 'ready');
});

test('somebody goes further in: another wait, with its own seconds', () => {
  const shown = watch(
    (s) => ({ ...plain(Math.floor(3 * s), 300), streamable: true }),
    30,
    700,
    new StartClock(),
    (s) => ({ from: s < 10 ? 0.2 : 0.8 })
  );
  goesOneWay(
    shown.filter((w) => w.at < 10),
    'to the first place'
  );
  goesOneWay(
    shown.filter((w) => w.at >= 10),
    'to the second one'
  );
  const [before, after] = [9.75, 10.5].map(
    (at) => shown.find((w) => w.at === at).seconds
  );
  assert.ok(before < 20 && after > 60, `${before} s, then ${after} s`);
});

test('it plays, and stops later for more of it: another wait', () => {
  const clock = new StartClock();
  const from = { from: 0.5 };
  const have = (s) => Math.floor(s < 40 ? 3 * s : 120 + s - 40);
  const answer = (s) => ({ ...plain(have(s), 200), streamable: true });
  const first = watch(answer, 38, 700, clock, from);
  assert.equal(first.at(-1).phase, 'ready');
  // Nobody looks while it plays
  const again = [];
  for (let s = 45; s < 90; s += 0.25) {
    clock.note(answer(s), T + s * 1000);
    again.push({ at: s, ...clock.read(T + s * 1000, { from: 0.51 + 0.2 }) });
  }
  goesOneWay(again, 'the second wait');
  assert.ok(again[4].seconds > 5, `${again[4].seconds} s`);
});

test('the index is at the end, so it needs more pieces than it said at first: it still counts down', () => {
  // The node counts 4 pieces with the end, until that is there some seconds after the first, and 11 then
  for (const pace of [0.8, 1, 1.1, 1.5, 2, 3])
    for (const end of [0.1, 0.6, 1, 2]) {
      const name = `${pace} a second, the end after ${end} s`;
      StartClock.forgetPace();
      const have = (s) => (s < 1 ? 0 : 1 + Math.floor((s - 1) * pace));
      const shown = watch(
        (s) => {
          const isHere = s >= 1 + end;
          const some = Math.min(have(s), isHere ? 11 : 3);
          const need = isHere ? 11 : 4;
          return {
            ...streamed(some, some && need, have(s), 600),
            streamable: have(s) >= 11,
          };
        },
        2 + 11 / pace
      );
      goesOneWay(shown, name);
      const said = saidOf(shown).filter((x) => !/^Looking|^Found/.test(x));
      assert.deepEqual(said, ['seconds', 'Starting…'], name);
    }
});

test('most of it was here already: "Almost there" only when it is later than it said', () => {
  // It broke off with 85 of 100 pieces: one more every 1.2 s, and the last two never
  const have = (s) => Math.min(98, 85 + Math.floor(s / 1.2));
  const shown = watch(
    (s) => ({ ...plain(have(s), 100), streamable: true }),
    40,
    700,
    new StartClock(),
    { whole: true }
  );
  goesOneWay(shown, 'broken off');
  const early = shown.filter((w) => w.at < 12);
  assert.ok(
    early.every((w) => waitWords(w).line === 'Fetching the video…'),
    saidOf(early).join(' > ')
  );
  const said = saidOf(shown);
  const from = said.indexOf('seconds');
  assert.ok(from > 0, said.join(' > '));
  assert.ok(said.slice(from + 1).includes('Almost there… 98 of 100 pieces'));
});

test('the small player: the seconds, or the pieces', () => {
  const w = watch((s) => streamed(s < 1 ? 1 : 5, 6), 20);
  assert.match(shortWait(w.find((x) => x.at === 2)), /^\d+ s$/);
  assert.equal(shortWait(w.at(-1)), '5/6');
  const many = { ...w.at(-1), have: 290, need: 400 };
  assert.equal(shortWait(many), '72%');
  assert.equal(shortWait({ ...many, seconds: 130 }), '2 min');
  assert.equal(shortWait(new StartClock().read(T)), null);
});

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
    goesOneWay(shown, `pace ${pace}`);
    const counted = shown.filter((w) => w.phase === 'start');
    assert.ok(counted.length >= 2);
    for (const w of counted) {
      assert.ok(w.seconds > 0, 'a number all along');
      // From half of the way on. More than it takes here, as the last pieces are seldom as quick as the others
      const over = w.seconds - (done + 0.8 - w.at);
      if (w.at > 1 + (done - 1) / 2)
        assert.ok(
          over <= 11 && over >= -2.5 - (done - w.at) * 0.6,
          `pace ${pace}: at ${w.at} s it said ${w.seconds}, right was ${done + 0.8 - w.at}`
        );
    }
    // Too short a wait for more at 3 or 12 a second
    assert.ok(
      counted.at(-1).progress > (pace > 2 ? 0.02 : 0.3),
      `pace ${pace}: ${counted.at(-1).progress}`
    );
    assert.ok(
      counted.at(-1).seconds <= 12,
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
  assert.ok(w.seconds > 5 && w.seconds <= 16, `${w.seconds} s`);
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
  goesOneWay(shown, 'all of it');
  // The last pieces are seldom as quick as the others
  assert.ok(last.seconds >= 88 && last.seconds < 115, `${last.seconds} s`);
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
  // Too few came to tell how fast it goes
  clock.note({ ...s, localChunkCount: 54 }, T + 500);
  assert.equal(clock.read(T + 500, { whole: true }).seconds, null);
  clock.note({ ...s, localChunkCount: 60 }, T + 1000);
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
  assert.equal(waitWords(w).more, '7 of 14 pieces', 'those for the start');
  assert.match(waitWords(w).line, /^Some pieces are missing/);
  // Only the node can tell that: without its word they may just be slow
  clock.note(streamed(7, 14, 216), T + 18_500);
  assert.equal(waitWords(clock.read(T + 18_500)).line, 'Waiting for more pieces…');
  clock.note(streamed(8, 14, 217), T + 19_000);
  assert.equal(clock.read(T + 19_000).phase, 'start');
});

test('it learns that it needs many more pieces: no number, instead of a higher one', () => {
  const clock = new StartClock();
  clock.note(streamed(9, 14), T - 300);
  clock.note(streamed(10, 14), T);
  const first = clock.read(T).seconds;
  assert.ok(first <= 12, `${first} s`);
  clock.note(streamed(13, 14), T + 700);
  clock.note(streamed(13, 14), T + 1400);
  const next = clock.read(T + 1500);
  assert.ok(next.seconds < first, `${next.seconds} s`);
  clock.note(streamed(13, 60), T + 2100);
  const w = clock.read(T + 2200);
  assert.equal(w.seconds, null);
  assert.ok(w.progress >= next.progress);
  const { line, more } = waitWords(w);
  assert.equal(line, 'Waiting for more of the beginning…');
  assert.equal(more, '13 of 60 pieces');
});

test('it learns that it needs all of the file: no higher number, and the bar stays', () => {
  const need = (s) => (s < 6 ? 14 : 200);
  const shown = watch(
    (s) => streamed(Math.floor(2 * s), need(s), Math.floor(2 * s), 201),
    60
  );
  goesOneWay(shown, 'all after all');
  const last = shown.at(-1);
  assert.deepEqual([last.phase, last.seconds], ['whole', null]);
  assert.match(
    waitWords(last).more,
    /needs all pieces first · 1[12]\d of 201 pieces$/
  );
});

test('a wait for all of it, once quick and once slow: down only', () => {
  // 400 pieces: 8 a second, then one, nothing for 14 s, and 8 again
  const have = (s) =>
    Math.min(
      400,
      Math.floor(
        s < 20 ? 8 * s : s < 50 ? 140 + s : s < 64 ? 190 : 190 + 8 * (s - 64)
      )
    );
  for (const waitFor of [{ whole: true }, { from: 0.8 }]) {
    const clock = new StartClock();
    clock.read(T, waitFor);
    const shown = watch(
      (s) => ({ ...plain(have(s), 400), streamable: true }),
      80,
      700,
      clock,
      waitFor
    );
    goesOneWay(shown, JSON.stringify(waitFor), true);
    assert.ok(shown.some((w) => w.seconds > 5));
    const stuck = shown.filter((w) => w.phase === 'stuck');
    assert.ok(stuck.length > 0);
    assert.ok(stuck.every((w) => w.progress > 0.4 && w.need));
    // Slow for long: it says so in words
    const slow = waitWords(shown.find((w) => w.at === 48));
    assert.equal(slow.time, null);
    assert.equal(slow.line, 'Fetching the video…');
    assert.match(slow.more, /^18\d of \d+ pieces$/);
  }
});

test('nobody sends any more: the bar stays where it was', () => {
  const have = (s) => (s < 5 ? Math.floor(s) : 5);
  const shown = watch((s) => streamed(have(s), 14), 40);
  goesOneWay(shown, 'stuck');
  const stuck = shown.at(-1);
  assert.equal(stuck.phase, 'stuck');
  assert.ok(stuck.progress > 0.1);
  assert.equal(waitWords(stuck).more, '5 of 14 pieces');
});

test('the node does not answer for a while: the same wait for somebody who sees it all', () => {
  const clock = new StartClock();
  const shown = [];
  const answers = [0, 700, 1400, 2100, 2800, 24_000, 24_700, 25_400];
  for (let ms = 0; ms <= 26_000; ms += 50) {
    if (answers.includes(ms))
      clock.note(streamed(1 + answers.indexOf(ms), 14), T + ms);
    if (ms % 250 === 0) shown.push({ at: ms / 1000, ...clock.read(T + ms) });
  }
  goesOneWay(shown, 'a silent node');
  assert.equal(shown.find((w) => w.at === 20).phase, 'connect');
  assert.equal(shown.at(-1).phase, 'start');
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
  const shown = watch((s) => streamed(s < 1 ? 12 : 13, 14, 20), 14);
  assert.ok(shown.every((w) => w.seconds !== 0));
  const last = shown.at(-1);
  assert.equal(waitWords(last).time, null);
  assert.ok(last.progress <= 0.97);
  // All that it needs is there, and it does not say yet that it can start
  const clock = new StartClock();
  const from = { from: 0.1 };
  clock.read(T, from);
  const texts = new Set();
  for (let ms = 0; ms < 12_000; ms += 250) {
    if (ms % 750 === 0) {
      const some = Math.min(30, 2 + ms / 125);
      clock.note(streamed(Math.min(6, some), 6, some, 200), T + ms);
    }
    texts.add(waitWords(clock.read(T + ms, from)).line);
  }
  assert.equal([...texts].at(-1), 'Any moment now…');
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
  StartClock.forgetPace();
  const usual = secondsFor40();
  assert.ok(quick < usual, `${quick} s at 20 pieces a second, ${usual} s at 3`);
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
  assert.equal(startsFrom({ startAt: 50 }), null);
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
  // Further in is another wait
  assert.ok(clock.read(T + 21_000, { from: 0.9 }).phase !== 'ready');
  // A node that does not stream needs all of it all the same
  const older = new StartClock();
  older.read(T, from);
  for (let i = 0; i <= 5; i++) older.note(plain(5 * i, 200), T + 1000 * i);
  assert.equal(older.read(T + 5000, from).need, 200);
});

test('further in, and nobody knows how long it is: no total, and no seconds', () => {
  // (A sound says nothing of its length.)
  const from = { from: startsFrom({ startAt: 1800, startExact: true }) };
  const clock = new StartClock();
  clock.read(T, from);
  const read = (i, more) => {
    clock.note({ ...streamed(Math.min(i, 6), 6, i, 40), ...more }, T + 700 * i);
    return clock.read(T + 700 * i, from);
  };
  read(0);
  read(1);
  for (let i = 2; i < 40; i++) {
    const w = read(i, { streamable: i > 5 });
    assert.deepEqual(
      [w.phase, w.have, w.need, w.seconds, shortWait(w)],
      ['whole', null, null, null, null]
    );
    assert.equal(waitWords(w).sentence, 'Fetching the video…');
    assert.equal(waitWords(w).more, null);
  }
  // Nobody sends any more
  assert.equal(clock.read(T + 700 * 39 + 13_000, from).phase, 'stuck');
  assert.equal(read(40, { status: 'READY' }).phase, 'ready');
  // It broke off: then it does need all of them
  const cut = new StartClock();
  for (let i = 0; i < 20; i++) cut.note(streamed(6, 6, i, 40), T + 700 * i);
  assert.equal(cut.read(T + 14_000, { ...from, whole: true }).need, 40);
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

test('the place is known before the length of the video: the seconds only go down', () => {
  const clock = new StartClock();
  const shown = [];
  for (let ms = 0; ms <= 20_000; ms += 50) {
    // 300 pieces, 6 a second; the place is at 60 %, and until the length is known at the end
    if (ms % 700 === 0)
      clock.note(
        { ...plain(Math.floor((6 * ms) / 1000), 300), streamable: true },
        T + ms
      );
    if (ms % 250 === 0)
      shown.push({
        at: ms / 1000,
        ...clock.read(T + ms, { from: ms < 8000 ? 1 : 0.6 }),
      });
  }
  goesOneWay(shown, 'the length becomes known');
  const { seconds, need } = shown.at(-1);
  assert.equal(need, 186);
  assert.ok(seconds >= 10 && seconds <= 25, `${seconds} s`);
});

test('a last piece that is late: it counts down once, and then says what is missing', () => {
  const clock = new StartClock();
  for (let i = 0; i <= 13; i++) {
    clock.note(streamed(i, 14), T + 300 * i);
    clock.read(T + 300 * i);
  }
  const words = [];
  for (let ms = 4000; ms < 14_000; ms += 100) {
    if (ms % 1700 === 0) clock.note(streamed(13, 14), T + ms);
    const { line, time, more } = waitWords(clock.read(T + ms));
    const said = time ? time.join(' ') : `${line} ${more}`;
    if (said !== words.at(-1)) words.push(said);
  }
  const numbers = words.map((w) => parseInt(w)).filter((n) => n >= 0);
  assert.ok(numbers.length && numbers.length <= 6, words.join(' > '));
  assert.ok(numbers.every((n, i) => !i || n < numbers[i - 1]));
  assert.deepEqual(words.slice(numbers.length), [
    'Almost there… 13 of 14 pieces',
    'Waiting for the last piece… 13 of 14 pieces',
  ]);
});

test('the pieces for the start stay away while others come: no number then, nor one that jumps', () => {
  // As a film came in: [second, pieces for the start, all pieces]
  const film = [
    [0, 0, 0],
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
  const said = watch((s) => {
    const [, some, have] = film.findLast(([at]) => at <= s);
    return some ? streamed(some, 14, have) : streamed(0);
  }, 74);
  goesOneWay(said, 'a film');
  const numbers = (from, to) =>
    said.filter((w) => w.at > from && w.at < to).map((w) => w.seconds);
  assert.ok(numbers(10.5, 14).every((n) => n > 8));
  assert.deepEqual(new Set(numbers(20, 74)), new Set([null]));
  const waiting = said.find((w) => w.at > 40);
  assert.equal(waiting.phase, 'start');
  assert.equal(waitWords(waiting).line, 'Waiting for more of the beginning…');
  assert.equal(waitWords(waiting).more, '7 of 14 pieces');
  assert.ok(waiting.progress > said.find((w) => w.at > 25).progress);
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

test('an episode of only sound is called that, in the same words', () => {
  const wait = {
    ...{ phase: 'whole', progress: 0.1, timed: true, seconds: null },
    ...{ percent: null, have: 2, need: 9, almost: false, last: false },
    unusual: false,
  };
  const waits = [
    ...['connect', 'search', 'found', 'start', 'whole', 'fetch', 'stuck'],
    ...['build', 'broken', 'blocked', 'ready'],
  ].flatMap((phase) => [
    { ...wait, phase },
    { ...wait, phase, unusual: true },
    { ...wait, phase, seconds: 5 },
    { ...wait, phase, seconds: 0 },
    { ...wait, phase, almost: true },
    { ...wait, phase, last: true },
  ]);
  let named = 0;
  for (const w of waits)
    for (const auto of [true, false]) {
      const words = JSON.stringify(waitWords(w, auto));
      if (words.includes('video')) named++;
      assert.equal(
        JSON.stringify(waitWords(w, auto, undefined, true)),
        words.replaceAll('video', 'episode')
      );
    }
  assert.ok(named > 20, `${named} of ${2 * waits.length}`);
});

test('times in words', () => {
  assert.deepEqual(
    [5, 99, 100, 170, 5900, 6100].map((s) => inTime(s).join(' ')),
    ['5 s', '99 s', '2 min', '3 min', '98 min', '2 h']
  );
});
