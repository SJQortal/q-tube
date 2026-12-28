// Links to share: Q-Tube's own for what every version opens, this copy's for what only the newest one can show.
// node --test --experimental-strip-types --no-warnings scripts/test-share-links.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

const video = 'qtube_vid_clip_abc123_metadata';

async function linksAt(path, copy) {
  globalThis.location = { pathname: path };
  const { inThisApp } = await import(`../src/qt/lib/appName.ts?${copy}`);
  return inThisApp;
}

test('a copy under another name takes a link of Q-Tube for its own', async () => {
  const inThisApp = await linksAt('/render/APP/Other%20Copy/music', 'other');
  assert.equal(
    inThisApp('qortal://APP/Q-Tube/playlist/Ann/list?i=2'),
    'qortal://APP/Other%20Copy/playlist/Ann/list?i=2'
  );
});

test('Q-Tube itself, a preview and a test keep the link', async () => {
  const link = 'qortal://APP/Q-Tube/playlist/Ann/list';
  assert.equal((await linksAt('/render/APP/Q-Tube/', 'own'))(link), link);
  assert.equal((await linksAt('/render/hash/abc', 'preview'))(link), link);
});

test('a video is always shared as one of Q-Tube, an episode of only sound as one of this copy', async () => {
  globalThis.location = { pathname: '/render/APP/Other' };
  const { videoLink } = await import('../src/qt/lib/startAt.ts');
  const { SUBWIRE_EPISODES } = await import('../src/qt/lib/sources/subwire.ts');
  assert.equal(
    videoLink('Ann', video, 90),
    'qortal://APP/Q-Tube/video/Ann/qtube_vid_clip_abc123_metadata?t=90'
  );
  assert.match(videoLink('Ann', `${SUBWIRE_EPISODES}abc123`), /^qortal:\/\/APP\/Other\/podcasts\/video\/Ann\//);
});
