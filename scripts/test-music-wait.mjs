// A song on its way: the words of the music player, and what is asked of the node for the next one
// (src/qt/lib/music/songWait.ts, nextLook in src/qt/lib/streaming.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-music-wait.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { songFrom, songWait } from '../src/qt/lib/music/songWait.ts';
import { nextLook } from '../src/qt/lib/streaming.ts';
import { StartClock, wholeWait } from '../src/qt/lib/startWait.ts';

const wait = (phase, more = {}) => ({
  phase,
  progress: null,
  seconds: null,
  percent: null,
  have: null,
  need: null,
  almost: false,
  last: false,
  unusual: false,
  ...more,
});

test('words: the seconds until it starts, on a node that streams', () => {
  const w = wait('start', { seconds: 9, have: 3, need: 8 });
  assert.equal(songWait(w, false).text, 'Starts in about 9 s');
  assert.equal(songWait(w, true).text, 'Goes on in about 9 s');
  assert.equal(
    songWait(wait('start', { seconds: 0 }), false).text,
    'Any moment now…'
  );
  assert.equal(songWait(wait('start'), false).text, 'Getting this song…');
  assert.equal(
    songWait(wait('whole', { seconds: 200 }), false).text,
    'Starts in about 3 min'
  );
});

test('words: later than the seconds said, it is the pieces instead', () => {
  const late = { have: 2, need: 3, almost: true };
  assert.equal(
    songWait(wait('start', late), false).text,
    'Almost there, 2 of 3 pieces'
  );
  assert.equal(
    songWait(wait('start', { ...late, have: 2, need: 9, almost: false }), true)
      .text,
    'Getting more of this song…'
  );
  const longer = { ...late, almost: false, last: true };
  assert.equal(
    songWait(wait('start', longer), false).text,
    'Waiting for the last piece…'
  );
  assert.equal(
    songWait(wait('whole', { ...longer, have: 40, need: 42 }), false).text,
    'Waiting for the last pieces…'
  );
  assert.equal(
    songWait(wait('start', late), false).spoken,
    'Getting this song…'
  );
});

test('words: a song whose last pieces come late never says more seconds than before', () => {
  const clock = new StartClock();
  const texts = [];
  // 4 pieces are needed: they come after 1, 2, 12 and 25 s
  for (let ms = 0; ms < 25_000; ms += 250) {
    const some = [1, 2, 12, 25].filter((at) => at * 1000 <= ms).length;
    if (ms % 750 === 0)
      clock.note(
        {
          status: 'DOWNLOADING',
          localChunkCount: 1 + some,
          totalChunkCount: 30,
          streamable: false,
          ...(some && { localStartChunkCount: some, totalStartChunkCount: 4 }),
        },
        1000 + ms
      );
    const { text } = songWait(clock.read(1000 + ms), false);
    if (text !== texts.at(-1)) texts.push(text);
  }
  const seconds = texts.map((t) => /about (\d+) s$/.exec(t)?.[1]);
  const numbers = seconds.filter(Boolean).map(Number);
  assert.ok(numbers.length > 2, texts.join(' > '));
  assert.ok(numbers.every((n, i) => !i || n < numbers[i - 1]));
  assert.ok(
    seconds.lastIndexOf(String(numbers.at(-1))) < texts.length - 1 &&
      texts.at(-1) === 'Waiting for more pieces…',
    texts.join(' > ')
  );
  assert.ok(texts.includes('Almost there, 3 of 4 pieces'), texts.join(' > '));
});

test('words: an episode goes on from a place: the seconds are until that is here', () => {
  assert.deepEqual(songFrom(3, 600), { from: 0, beyond: 2 });
  assert.deepEqual(songFrom(360, 600), { from: 0.6, beyond: 2 });
  StartClock.forgetPace();
  const clock = new StartClock();
  const texts = [];
  // 120 pieces, 3 a second. It can start with 4, and goes on at 60 %: 74 pieces, after 24.7 s
  for (let ms = 0; ms <= 26_000; ms += 250) {
    const have = Math.floor((3 * ms) / 1000);
    if (ms % 750 === 0)
      clock.note(
        {
          status: 'DOWNLOADING',
          localChunkCount: have,
          totalChunkCount: 120,
          streamable: have >= 4,
          ...(have &&
            have < 4 && {
              localStartChunkCount: have,
              totalStartChunkCount: 4,
            }),
        },
        1000 + ms
      );
    const { text } = songWait(clock.read(1000 + ms, songFrom(360, 600)), true);
    const seconds = /^Goes on in about (\d+) s$/.exec(text)?.[1];
    if (seconds) texts.push([ms / 1000, +seconds]);
  }
  assert.ok(texts.length > 60, `${texts.length} looks with a number`);
  assert.ok(texts.every(([, n], i) => !i || n <= texts[i - 1][1]));
  for (const [at, n] of texts)
    assert.ok(Math.abs(25 - at - n) <= 6, `at ${at} s it said ${n} s`);
});

test('words: the seconds are not read out one by one', () => {
  const spoken = new Set(
    [9, 8, 7, 1, 0].map(
      (seconds) => songWait(wait('start', { seconds }), false).spoken
    )
  );
  assert.equal(spoken.size, 1);
});

test('words: how much of it is here, on a node that does not stream', () => {
  const s = (localChunkCount) =>
    wholeWait({ status: 'DOWNLOADING', localChunkCount, totalChunkCount: 20 });
  assert.equal(songWait(s(0), false).text, 'Getting this song…');
  assert.equal(songWait(s(9), false).text, 'Getting this song… 45%');
  assert.equal(songWait(wholeWait(null), false).text, 'Getting this song…');
});

test('words: each other wait has its own', () => {
  assert.equal(songWait(wait('search'), false).text, 'Looking for this song…');
  assert.equal(
    songWait(wait('search', { unusual: true }), false).text,
    'Still looking for this song…'
  );
  assert.equal(
    songWait(wait('stuck', { unusual: true }), false).text,
    'Some pieces are missing on the network…'
  );
  assert.equal(songWait(wait('build'), false).text, 'Preparing this song…');
  assert.equal(songWait(wait('ready'), false).text, 'Starting…');
  assert.equal(
    songWait(wait('ready'), true).text,
    'Getting more of this song…'
  );
});

test('words: a small song, from the first piece to the start', () => {
  const clock = new StartClock();
  const texts = [];
  const say = (at) => texts.push(songWait(clock.read(at), false).text);
  const s = (local, some) => ({
    status: 'DOWNLOADING',
    localChunkCount: local,
    totalChunkCount: 9,
    streamable: false,
    localStartChunkCount: some,
    totalStartChunkCount: 3,
  });
  clock.note({ status: 'PUBLISHED', streamable: false }, 0);
  say(100);
  clock.note(s(2, 0), 1000);
  clock.note(s(3, 1), 2000);
  say(2100);
  clock.note(s(5, 2), 3000);
  say(3100);
  clock.note({ ...s(6, 3), streamable: true }, 3600);
  say(3700);
  assert.equal(texts[0], 'Looking for this song…');
  assert.match(texts[1], /^Starts in about \d+ s$/);
  assert.match(texts[2], /^(Starts in about \d+ s|Any moment now…)$/);
  assert.equal(texts[3], 'Starting…');
});

test('the next file: asked for until it is here, and seldom then', () => {
  const look = (status, more) => nextLook({ status, ...more });
  const first = look('PUBLISHED');
  assert.ok(first.fetch && !first.build && first.look <= 5000);
  assert.ok(look('DOWNLOADING').fetch);
  assert.ok(look('MISSING_DATA').fetch);
  // All pieces are there: a node that does not stream puts them together when asked.
  assert.deepEqual(look('DOWNLOADED'), {
    look: first.look,
    build: true,
    fetch: false,
  });
  // One that streams does it by itself; asked twice, it can fail.
  assert.ok(!look('DOWNLOADED', { streamable: true }).build);
  assert.ok(!look('BUILDING').fetch && !look('BUILDING').build);
  // It can start. The node goes on with the rest as long as somebody asks about it.
  const soon = look('DOWNLOADING', { streamable: true });
  assert.ok(soon.look > first.look && soon.look < 10 * 60_000);
  // What the node says once can be wrong, and it can delete a file again.
  for (const status of [
    'READY',
    'NOT_PUBLISHED',
    'BLOCKED',
    'UNSUPPORTED',
    'BUILD_FAILED',
  ]) {
    const { look: later, build, fetch } = look(status);
    assert.ok(later >= 60_000 && Number.isFinite(later) && !build && !fetch);
  }
});
