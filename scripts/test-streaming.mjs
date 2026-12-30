// Playing a video while the node still downloads it (src/qt/lib/streaming.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-streaming.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  askAgainIn,
  askAnew,
  canStart,
  fileState,
  greyParts,
  loadedParts,
  streamsFrom,
} from '../src/qt/lib/streaming.ts';

const DOWNLOADING = {
  status: 'DOWNLOADING',
  localChunkCount: 3,
  totalChunkCount: 100,
};
const NOTHING = { ready: false, complete: false, failed: false };
/** What a page says of the file after this answer of the node. */
const said = (s) => ({
  ready: canStart(s),
  complete: s?.status === 'READY',
  failed: s?.status === 'NOT_PUBLISHED',
});
/** The file after these answers, one after the other. */
const after = (answers, cut = false, was = NOTHING) =>
  answers.reduce((w, s) => fileState(w, said(s), cut), was);

test('a node says whether it streams, or does not tell', () => {
  assert.equal(streamsFrom(200, 'true\n'), true);
  assert.equal(streamsFrom(200, 'false'), false);
  // An older Core does not know the setting.
  assert.equal(streamsFrom(500, '<h2>HTTP ERROR 500</h2>'), false);
  assert.equal(streamsFrom(404, ''), false);
  // A public node lets nobody ask, or something before the node answers.
  for (const status of [401, 403, 429, 502, 503])
    assert.equal(streamsFrom(status, 'false'), null, String(status));
  assert.equal(streamsFrom(200, '<html>Welcome</html>'), null);
  assert.equal(streamsFrom(200, ''), null);
});

test('starts at READY, or once the node has enough of it', () => {
  assert.equal(canStart({ status: 'READY' }), true);
  assert.equal(canStart({ ...DOWNLOADING, streamable: true }), true);
  assert.equal(canStart({ ...DOWNLOADING, streamable: false }), false);
});

test('a node that does not stream says nothing of it: READY as ever', () => {
  for (const status of [
    'PUBLISHED',
    'DOWNLOADING',
    'DOWNLOADED',
    'BUILDING',
    'MISSING_DATA',
    'NOT_PUBLISHED',
  ])
    assert.equal(canStart({ status }), false);
  assert.equal(canStart(undefined), false);
  assert.equal(canStart(null), false);
});

test('asks until all of it is there, also while it plays', () => {
  assert.equal(askAgainIn({ status: 'READY' }, 1), false);
  assert.equal(askAgainIn({ status: 'NOT_PUBLISHED' }, 1), false);
  assert.equal(askAgainIn(undefined, 0), 1500);
  assert.equal(askAgainIn(DOWNLOADING, 20), 1500);
  assert.equal(askAgainIn(DOWNLOADING, 21), 3000);
  assert.equal(askAgainIn({ ...DOWNLOADING, streamable: true }, 21), 3000);
});

test('one about to start is asked about as often after a long wait', () => {
  assert.equal(askAgainIn({ ...DOWNLOADING, streamable: false }, 400), 1000);
  const counted = {
    ...DOWNLOADING,
    streamable: false,
    localStartChunkCount: 3,
    totalStartChunkCount: 14,
  };
  assert.equal(askAgainIn(counted, 400), 700);
});

test('it plays on when the node says no more that it can', () => {
  const plays = { ready: true, complete: false, failed: false };
  assert.deepEqual(after([{ ...DOWNLOADING, streamable: true }]), plays);
  assert.deepEqual(
    after([{ ...DOWNLOADING, streamable: true }, DOWNLOADING]),
    plays
  );
  assert.deepEqual(
    after([
      { ...DOWNLOADING, streamable: true },
      { ...DOWNLOADING, streamable: false },
    ]),
    plays
  );
  assert.deepEqual(
    after([{ ...DOWNLOADING, streamable: true }, { status: 'NOT_PUBLISHED' }]),
    plays
  );
});

test('complete stays complete', () => {
  assert.deepEqual(after([{ status: 'READY' }, DOWNLOADING]), {
    ready: true,
    complete: true,
    failed: false,
  });
});

test('one that broke off waits for all of it, not for another start', () => {
  const start = { ...DOWNLOADING, streamable: true };
  assert.deepEqual(after([start, start], true), NOTHING);
  assert.deepEqual(after([start, { status: 'READY' }], true), {
    ready: true,
    complete: true,
    failed: false,
  });
  // The page it is opened on again has no answer yet.
  assert.deepEqual(after([{ status: 'READY' }, DOWNLOADING], true), {
    ready: true,
    complete: true,
    failed: false,
  });
  // Taken off the network meanwhile.
  assert.deepEqual(after([start, { status: 'NOT_PUBLISHED' }], true), {
    ready: false,
    complete: false,
    failed: true,
  });
});

test('one that never could play and is not on the network has failed', () => {
  assert.deepEqual(after([DOWNLOADING, { status: 'NOT_PUBLISHED' }]), {
    ready: false,
    complete: false,
    failed: true,
  });
  assert.equal(
    after([{ status: 'NOT_PUBLISHED' }, { status: 'READY' }]).failed,
    false
  );
});

test('a node that forgot the stream is asked for the download again', () => {
  assert.equal(askAnew(DOWNLOADING, true), true);
  assert.equal(askAnew({ status: 'PUBLISHED' }, true), true);
  assert.equal(askAnew({ ...DOWNLOADING, streamable: false }, true), false);
  assert.equal(askAnew({ ...DOWNLOADING, streamable: true }, true), false);
});

test('a node that puts the file together is left alone, and so is one that never streams', () => {
  for (const status of ['DOWNLOADED', 'BUILDING', 'BUILT'])
    assert.equal(askAnew({ status }, true), false);
  for (const status of ['PUBLISHED', 'DOWNLOADING', 'MISSING_DATA'])
    assert.equal(askAnew({ status }, false), false);
});

test('the timeline shows which parts the node has', () => {
  assert.equal(loadedParts(null), null);
  assert.equal(loadedParts(DOWNLOADING), null, 'an older node does not say');
  assert.deepEqual(loadedParts({ ...DOWNLOADING, loadedParts: [] }), []);
  assert.deepEqual(
    loadedParts({
      ...DOWNLOADING,
      loadedParts: [{ from: 0, to: 12.5 }, { from: 50, to: 75 }],
    }),
    [{ from: 0, to: 0.125 }, { from: 0.5, to: 0.75 }]
  );
  assert.deepEqual(loadedParts({ status: 'READY' }), [{ from: 0, to: 1 }]);
  assert.deepEqual(
    loadedParts({
      ...DOWNLOADING,
      loadedParts: [null, { from: 5 }, { from: -3, to: 130 }, { from: 9, to: 9 }],
    }),
    [{ from: 0, to: 1 }],
    'only what makes sense'
  );
});

test('with what the browser holds, in one piece where they touch', () => {
  const node = [{ from: 0, to: 0.2 }, { from: 0.5, to: 0.6 }];
  assert.deepEqual(greyParts(null, null), []);
  assert.deepEqual(greyParts(null, { from: 0.1, to: 0.3 }), [{ from: 0.1, to: 0.3 }]);
  assert.deepEqual(greyParts(node, { from: 0, to: 0 }), node);
  assert.deepEqual(greyParts(node, { from: 0.1, to: 0.3 }), [
    { from: 0, to: 0.3 },
    { from: 0.5, to: 0.6 },
  ]);
  assert.deepEqual(greyParts(node, { from: 0.2, to: 0.5 }), [{ from: 0, to: 0.6 }]);
  assert.deepEqual(node, [{ from: 0, to: 0.2 }, { from: 0.5, to: 0.6 }], 'left as it was');
});
