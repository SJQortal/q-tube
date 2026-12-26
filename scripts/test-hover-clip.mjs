// Checks the short silent clip that plays while the pointer is over a video (lib/hoverClip.ts): the
// check of one that somebody else published, where in the video it is taken, how large a listing
// with one may be (the clip goes first, then the pictures as without one), what happens to it when
// a listing is changed or gets another file, and how it is kept on this device.
// Making one needs a browser. The node, Hub, the canvas, the video and its encoder, and the storage
// are made up here; nothing is published.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-hover-clip.mjs   (Node 22.6 or newer)
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// The app's modules import without extensions and use TypeScript that type stripping does not
// take: they are compiled with the project's TypeScript as they load.
const hooks = `
import { readFile } from 'node:fs/promises';
let ts;
export async function initialize(data) { ts = (await import(data.typescript)).default; }
// The device's storage, in memory.
const idb = \`
const all = (globalThis.device ??= new Map());
export const createStore = (db, name) => db + '/' + name;
export const get = async (k, s) => structuredClone(all.get(s + ':' + k));
export const set = async (k, v, s) => void all.set(s + ':' + k, structuredClone(v));
export const del = async (k, s) => void all.delete(s + ':' + k);
export const clear = async () => all.clear();
export const keys = async () => [];
export const entries = async () => [];
export const getMany = async (ks, s) => Promise.all(ks.map((k) => get(k, s)));
export const setMany = async (es, s) => void es.forEach(([k, v]) => set(k, v, s));
export const delMany = async (ks, s) => void ks.forEach((k) => del(k, s));
export const update = async (k, f, s) => set(k, f(await get(k, s)), s);\`;
export async function resolve(specifier, context, next) {
  if (specifier === 'idb-keyval') return { url: 'data:text/javascript,' + encodeURIComponent(idb), shortCircuit: true };
  try {
    return await next(specifier, context);
  } catch (e) {
    if (!/^\\.\\.?\\//.test(specifier) || !/\\.tsx?$/.test(context.parentURL ?? '')) throw e;
    for (const end of ['.ts', '.tsx', '/index.ts']) {
      try { return await next(specifier + end, context); } catch {}
    }
    throw e;
  }
}
export async function load(url, context, next) {
  if (/\\.css$/.test(url)) return { format: 'module', source: '', shortCircuit: true };
  if (!/\\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context);
  const source = (await readFile(new URL(url), 'utf8')).replaceAll('import.meta.env', '({ DEV: false })');
  const { outputText } = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  return { format: 'module', source: outputText, shortCircuit: true };
}`;
register('data:text/javascript,' + encodeURIComponent(hooks), {
  data: {
    typescript: pathToFileURL(
      root + 'node_modules/typescript/lib/typescript.js'
    ).href,
  },
});

/** Whether Hub uses a public node, and how many characters a picture drawn here has per pixel of width. */
let publicNode = false;
let weight = 100;

// The app's long timers, which wait for an answer, do not keep the tests from ending.
const { setTimeout: later } = globalThis;
globalThis.setTimeout = (job, ms, ...rest) => {
  const timer = later(job, ms, ...rest);
  if (ms >= 10_000) timer.unref();
  return timer;
};
globalThis.window = {
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
};
globalThis.document = {
  documentElement: { dataset: {} },
  addEventListener() {},
  visibilityState: 'visible',
  createElement: () => ({
    getContext: () => ({ drawImage() {} }),
    toDataURL() {
      return `data:image/webp;base64,${'B'.repeat(this.width * weight)}`;
    },
  }),
};
globalThis.localStorage = {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
globalThis.DOMParser = class {
  parseFromString(html) {
    return { body: { textContent: html.replace(/<[^>]*>/g, ' ') } };
  }
};
globalThis.Image = class {
  naturalWidth = 1600;
  naturalHeight = 900;
  async decode() {
    if (this.src === BROKEN) throw new Error('not a picture');
  }
};
const BROKEN = 'data:image/webp;base64,broken';
/** The listings the node has, by identifier, and how often each was asked for. */
const onNode = new Map();
const askedFor = [];
globalThis.fetch = async (url) => {
  const { pathname } = new URL(url, 'http://node');
  const id = decodeURIComponent(pathname.split('/').at(-1));
  if (pathname.endsWith('/resources/search')) return Response.json([]);
  askedFor.push(id);
  return onNode.has(id)
    ? Response.json(onNode.get(id))
    : new Response('', { status: 404 });
};
globalThis.qortalRequest = async ({ action }) => {
  if (action === 'IS_USING_PUBLIC_NODE') return publicNode;
  throw new Error(`Hub does not know ${action}`);
};

const at = (p) => pathToFileURL(root + p).href;
const H = await import(at('src/qt/lib/hoverClip.ts'));
const V = await import(at('src/qt/lib/publishVideo.ts'));
const T = await import(at('src/qt/lib/publishTitle.ts'));
const D = await import(at('src/qt/lib/metaDoc.ts'));
const K = await import(at('src/qt/lib/clipStore.ts'));
const S = await import(at('src/qt/lib/service.ts'));
const E = await import(at('src/qt/lib/subscreen/utils/titleEdit.ts'));
const Q = await import(at('src/qt/lib/subscreen/utils/qdn.ts'));
const { fitPlan } = await import(at('src/qt/components/publish/fitPlan.ts'));
const M = await import(at('src/qt/components/publish/hoverClipMaker.ts'));

beforeEach(() => {
  publicNode = false;
  weight = 100;
  onNode.clear();
  askedFor.length = 0;
});

/** The start of an MP4 file, then `chars` characters of anything. */
const mp4 = (chars = 40) =>
  `data:video/mp4;base64,AAAAHGZ0eXBpc281${'A'.repeat(chars)}`;
const SIZE = 5_000_000;
const clip = (over = {}) => ({
  v: 1,
  data: mp4(),
  at: [6, 18, 30],
  len: 2,
  fileSize: SIZE,
  ...over,
});
const doc = (hoverClip, over = {}) => ({
  title: 'The night ferry',
  fileSize: SIZE,
  hoverClip,
  ...over,
});

// ---------------------------------------------------------------- the check

test('a clip as it is published is read, and nothing else goes along', () => {
  assert.deepEqual(H.clipOf(doc(clip())), clip());
  assert.deepEqual(H.clipOf(doc({ ...clip(), more: '<b>' })), clip());
  // A size written as text, as some apps do.
  assert.deepEqual(H.clipOf(doc(clip(), { fileSize: String(SIZE) })), clip());
});

test('anything that is not a clip is none', () => {
  const none = (value, over) =>
    assert.equal(
      H.clipOf(doc(value, over)),
      null,
      JSON.stringify(value)?.slice(0, 120)
    );
  for (const whole of [undefined, null, 'x', 7, [], [doc(clip())]])
    assert.equal(H.clipOf(whole), null);
  for (const value of [
    undefined,
    null,
    1,
    true,
    'data:video/mp4;base64,AAAA',
    [],
    [clip()],
    {},
  ])
    none(value);
  for (const v of [undefined, 0, 2, '1', true]) none(clip({ v }));
  for (const data of [
    undefined,
    null,
    7,
    [mp4()],
    { toString: () => mp4() },
    '',
    'https://example.com/a.mp4',
    '/arbitrary/VIDEO/someone/qtube_vid_x',
    'javascript:alert(1)',
    'blob:null/1',
    mp4().replace('video/mp4', 'text/html'),
    mp4().replace('video/mp4', 'video/webm'),
    mp4().replace('video/mp4', 'image/svg+xml'),
    mp4().replace('video/mp4', 'video/mp4;codecs=x'),
    mp4().replace('data:', 'DATA:'),
    ` ${mp4()}`,
    `${mp4()}\n`,
    `${mp4()}"><script>`,
    `${mp4(39)}<`,
    `${mp4(36)}====`,
    `${mp4(20)}=${'A'.repeat(19)}`,
    mp4(41),
    'data:video/mp4;base64,',
    'data:video/mp4;base64,AAAA',
    // A playlist, which would make the browser load from other servers.
    `data:video/mp4;base64,${btoa('#EXTM3U\n#EXTINF:9,\nhttps://example.com/a.ts\n')}`,
    `data:video/mp4;base64,${btoa('<html><script>alert(1)</script></html>')}`,
  ])
    none(clip({ data }));
  for (const at of [
    undefined,
    null,
    6,
    '6,18,30',
    [],
    [6, 18],
    [6, 18, 30, 40],
    [6, 18, NaN],
    [6, 18, Infinity],
    [6, 18, '30'],
    [6, 18, null],
    [-1, 18, 30],
    [6, 6, 30],
    [30, 18, 6],
    { 0: 6, 1: 18, 2: 30, length: 3 },
  ])
    none(clip({ at }));
  for (const len of [undefined, null, '2', NaN, Infinity, -2, 0, 11, 1e9])
    none(clip({ len }));
  for (const fileSize of [undefined, null, '5000000', NaN, Infinity, -1, 0])
    none(clip({ fileSize }));
  assert.equal(H.clipOf(doc(clip({ fileSize: 0 }), { fileSize: 0 })), null);
});

test('a clip of another file is none: another app replaced the file and kept the field', () => {
  assert.equal(H.clipOf(doc(clip(), { fileSize: SIZE + 1 })), null);
  assert.equal(H.clipOf(doc(clip(), { fileSize: undefined })), null);
  assert.equal(H.clipOf(doc(clip(), { fileSize: 'large' })), null);
});

test('a clip may have 400,000 characters', () => {
  const start = mp4(0).length;
  const most = H.CLIP_MAX_CHARS - start;
  const full = mp4(most - (most % 4));
  assert.ok(full.length > H.CLIP_MAX_CHARS - 4);
  assert.ok(H.clipOf(doc(clip({ data: full }))));
  assert.equal(H.clipOf(doc(clip({ data: `${full}AAAA` }))), null);
});

test('a clip without a picture, or with a huge one, is not played', () => {
  for (const [w, h] of [
    [426, 240],
    [240, 426],
    [2, 2],
    [1280, 720],
    [720, 1280],
  ])
    assert.equal(H.isPlayable(w, h), true, `${w} x ${h}`);
  for (const [w, h] of [
    [0, 0],
    [426, 0],
    [1282, 720],
    [1920, 1080],
    [7680, 4320],
    [16_000, 60],
  ])
    assert.equal(H.isPlayable(w, h), false, `${w} x ${h}`);
});

// ---------------------------------------------------------------- the places and the picture

test('the three places are at about 15, 45 and 75 % of the video', () => {
  const places = H.clipPlaces(100);
  assert.deepEqual(
    places.map((p) => p[0]),
    [15, 45, 75]
  );
  for (const [i, share] of [15, 45, 75].entries())
    assert.ok(places[i].every((t) => Math.abs(t - share) <= 4));
  assert.equal(new Set(places[1]).size, 5);
});

test('the parts never meet and stay inside the video, whichever places are taken', () => {
  for (const length of [
    8, 8.01, 8.5, 9, 10, 12.34, 20, 61, 600, 7200, 40_000,
  ]) {
    const [a, b, c] = H.clipPlaces(length);
    for (const x of a)
      for (const y of b)
        for (const z of c) {
          assert.ok(x >= 0 && z + 2 <= length, `${length}: ${x} ${y} ${z}`);
          assert.ok(
            y - x >= 1.99 && z - y >= 1.99,
            `${length}: ${x} ${y} ${z}`
          );
        }
  }
});

test('a video shorter than eight seconds, or of unknown length, gets no clip', () => {
  for (const length of [0, 1, 5, 7.99, NaN, Infinity, -10])
    assert.equal(H.clipPlaces(length), null);
});

test('the picture keeps the shape of the video, in even numbers, and never grows', () => {
  const size = (w, h) => Object.values(H.clipSize(w, h));
  assert.deepEqual(size(1920, 1080), [426, 240]);
  assert.deepEqual(size(3840, 2160), [426, 240]);
  assert.deepEqual(size(1080, 1920), [240, 426]);
  assert.deepEqual(size(1000, 1000), [240, 240]);
  assert.deepEqual(size(1440, 1080), [320, 240]);
  assert.deepEqual(size(1920, 800), [426, 178]);
  assert.deepEqual(size(320, 180), [320, 180]);
  assert.deepEqual(size(161, 91), [160, 90]);
  for (const [w, h] of [
    [1919, 1079],
    [853, 480],
    [4000, 10],
    [7, 5],
  ])
    assert.ok(size(w, h).every((n) => n % 2 === 0 && n >= 2 && n <= 426));
});

// ---------------------------------------------------------------- publishing a video

const file = (name = 'ferry.mp4', size = SIZE) => {
  const f = new File(['x'], name, { type: 'video/mp4' });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const picture = (chars) => `data:image/webp;base64,${'A'.repeat(chars)}`;
const input = (over = {}) => ({
  file: file(),
  title: 'The night ferry',
  description: '',
  cover: picture(80_000),
  extracts: [1, 2, 3, 4].map((n) => picture(60_000 + n)),
  duration: 60,
  ...over,
});
const build = (videos, playlist) =>
  V.buildPlan({
    name: 'Tester',
    videos,
    category: 3,
    subcategory: null,
    playlist,
  });
const NONE = { kind: 'none' };
const listing = (r) =>
  JSON.parse(Buffer.from(r.data64, 'base64').toString('utf8'));
const planned = async (...videos) =>
  (await fitPlan(build, videos, NONE)).videos.map((v) => listing(v.document));
/** The width of a picture that was drawn here. */
const widthOf = (x) => (x.length - picture(0).length) / weight;

test('a video with a clip: the clip in its own field, and smaller hover pictures for older apps', async () => {
  const [d] = await planned(input({ hoverClip: clip() }));
  assert.deepEqual(d.hoverClip, clip());
  assert.deepEqual(H.clipOf(d), clip());
  assert.deepEqual(d.extracts.map(widthOf), [480, 480, 480, 480]);
  assert.ok(d.extracts.every((x) => x.startsWith('data:image/')));
  assert.equal(d.videoImage, picture(80_000));
});

test('a video without a clip is published as ever', async () => {
  const plain = input();
  const [d] = await planned(plain);
  assert.equal('hoverClip' in d, false);
  assert.deepEqual(d.extracts, plain.extracts);
  const [e] = await planned(input({ hoverClip: null }));
  assert.equal('hoverClip' in e, false);
});

test('a listing with a clip may have 850,000 characters', async () => {
  // About 215,000 of clip, 192,000 of pictures and the thumbnail, a third more in base64.
  const long = clip({ data: mp4(215_000) });
  const [d] = await planned(
    input({ hoverClip: long, cover: picture(200_000) })
  );
  const size = H.documentSize(d);
  assert.ok(
    size > V.DOCUMENT_BUDGET && size <= H.CLIP_DOCUMENT_BUDGET,
    `${size}`
  );
  assert.deepEqual(d.hoverClip, long);
  assert.equal(d.videoImage, picture(200_000));
});

test('too large with a clip: the clip goes first, and the pictures are as they were', async () => {
  const big = {
    cover: picture(150_000),
    extracts: [1, 2, 3, 4].map((n) => picture(65_000 + n)),
  };
  weight = 200;
  const [d] = await planned(
    input({ ...big, hoverClip: clip({ data: mp4(200_000) }) })
  );
  assert.equal('hoverClip' in d, false);
  assert.deepEqual(d.extracts, big.extracts);
  assert.equal(d.videoImage, big.cover);
});

test('too large even without the clip: the same steps as a video that had none', async () => {
  const big = {
    cover: picture(300_000),
    extracts: [1, 2, 3, 4].map(() => picture(120_000)),
  };
  weight = 150;
  const [had] = await planned(
    input({ ...big, hoverClip: clip({ data: mp4(380_000) }) })
  );
  const [never] = await planned(input(big));
  assert.equal('hoverClip' in had, false);
  assert.deepEqual(had.extracts, never.extracts);
  assert.equal(had.videoImage, never.videoImage);
  assert.ok(H.documentSize(had) <= V.DOCUMENT_BUDGET);
});

test('several videos at once: each listing has its own clip and its own limit', async () => {
  weight = 200;
  const docs = await planned(
    input({ hoverClip: clip() }),
    input({ title: 'Second' }),
    input({
      title: 'Third',
      cover: picture(300_000),
      hoverClip: clip({ data: mp4(300_000) }),
    }),
    ...Array.from({ length: 17 }, (_, i) =>
      input({
        title: `More ${i}`,
        cover: picture(30_000),
        hoverClip: clip({ at: [i + 1, i + 20, i + 40] }),
      })
    )
  );
  assert.deepEqual(docs[0].hoverClip, clip());
  assert.equal('hoverClip' in docs[1], false);
  assert.equal('hoverClip' in docs[2], false);
  docs
    .slice(3)
    .forEach((d, i) =>
      assert.deepEqual(d.hoverClip.at, [i + 1, i + 20, i + 40])
    );
  for (const d of docs)
    assert.ok(
      H.documentSize(d) <=
        (d.hoverClip ? H.CLIP_DOCUMENT_BUDGET : V.DOCUMENT_BUDGET)
    );
});

test('hover pictures that cannot be made smaller: the video goes without its clip, not without being published', async () => {
  const extracts = [BROKEN, picture(100)];
  const [d] = await planned(input({ extracts, hoverClip: clip() }));
  assert.equal('hoverClip' in d, false);
  assert.deepEqual(d.extracts, extracts);
});

test('a listing sent without a pick that did not go through keeps its clip', () => {
  const pick = {
    service: 'DOCUMENT',
    name: 'Tester',
    identifier: 'qtube_vid_next_aa_metadata',
  };
  const [v] = build(
    [input({ hoverClip: clip(), watchNext: [pick] })],
    NONE
  ).videos;
  const d = listing(
    V.listingWithout(v, new Set([`tester/${pick.identifier}`]))
  );
  assert.equal('watchNext' in d, false);
  assert.deepEqual(d.hoverClip, clip());
});

// ---------------------------------------------------------------- movies and series

const frames = (chars = 60_000) => ({
  status: 'done',
  progress: 4,
  duration: 60,
  extracts: [1, 2, 3, 4].map((n) => picture(chars + n)),
  readable: true,
});
const movie = (over = {}) => ({
  kind: 'movie',
  title: 'The night ferry',
  description: '',
  coverImage: picture(80_000),
  file: file(),
  movieFrames: frames(),
  credits: [],
  ...over,
});
const titlePlan = (draft, clips, kept = {}) =>
  T.planTitlePublish(
    draft,
    { name: 'Tester', publicNode: false },
    { ...kept, clips: new Map(clips) }
  );
/** The listings of a plan as Hub is sent them. */
async function listings(plan) {
  const sent = [];
  const send = async (batch) => {
    sent.push(...batch);
    return { sent: batch.map((r) => V.resourceKey(r)), failed: {} };
  };
  await T.runTitlePlan(
    plan,
    { name: 'Tester', publicKey: null, publicNode: false, send },
    new Set()
  ).catch(() => undefined);
  return sent.filter((r) => r.service === 'DOCUMENT').map(listing);
}

test('a movie with a clip, and one without', async () => {
  const draft = movie();
  const [d] = await listings(await titlePlan(draft, [[draft.file, clip()]]));
  assert.deepEqual(d.hoverClip, clip());
  assert.deepEqual(d.extracts.map(widthOf), [480, 480, 480, 480]);
  assert.equal(d.videoImage, draft.coverImage);
  const [e] = await listings(await titlePlan(draft, []));
  assert.equal('hoverClip' in e, false);
  assert.deepEqual(e.extracts, draft.movieFrames.extracts);
});

test('a movie without a poster: its picture is the first hover picture at full size, clip or not', async () => {
  const draft = movie({ coverImage: undefined });
  const [d] = await listings(await titlePlan(draft, [[draft.file, clip()]]));
  assert.equal(d.videoImage, draft.movieFrames.extracts[0]);
  assert.equal(widthOf(d.extracts[0]), 480);
});

test('a movie too large with its clip: the clip goes first, then as without one', async () => {
  const draft = movie({
    coverImage: picture(300_000),
    movieFrames: frames(20_000),
  });
  weight = 200;
  const long = clip({ data: mp4(300_000) });
  const [d] = await listings(await titlePlan(draft, [[draft.file, long]]));
  assert.equal('hoverClip' in d, false);
  assert.deepEqual(d.extracts, draft.movieFrames.extracts);
  // Without the pictures there would be room, but only the clip had to go: it is what goes.
  const large = movie({ coverImage: picture(300_000) });
  const plan = await titlePlan(large, [[large.file, long]]);
  assert.deepEqual(plan.tooBig, []);
  const [e] = await listings(plan);
  const [f] = await listings(await titlePlan(large, []));
  assert.equal('hoverClip' in e, false);
  assert.deepEqual(e, {
    ...f,
    code: e.code,
    commentsId: e.commentsId,
    videoReference: e.videoReference,
  });
});

test('a series: each episode has the clip of its own file', async () => {
  const files = [1, 2, 3].map((n) => file(`e${n}.mp4`, SIZE + n));
  const draft = {
    kind: 'series',
    title: 'Evenings',
    description: '',
    coverImage: picture(50_000),
    credits: [],
    episodes: files.map((f, i) => ({
      file: f,
      title: `Evening ${i + 1}`,
      season: 1,
      episode: i + 1,
      frames: frames(),
    })),
  };
  const own = (n) => clip({ fileSize: SIZE + n, at: [n, n + 10, n + 20] });
  const docs = await listings(
    await titlePlan(draft, [
      [files[0], own(1)],
      [files[2], own(3)],
    ])
  );
  assert.deepEqual(
    docs.map((d) => d.hoverClip),
    [own(1), undefined, own(3)]
  );
  assert.deepEqual(
    docs.map((d) => H.clipOf(d)?.at ?? null),
    [[1, 11, 21], null, [3, 13, 23]]
  );
});

test('a clip that is ready only at the next Review: a new plan with it, under the same identifiers', async () => {
  const draft = movie();
  const early = await titlePlan(draft, []);
  assert.equal(T.lacksClip(early, new Map()), false);
  const ready = new Map([[draft.file, clip()]]);
  assert.equal(T.lacksClip(early, ready), true);
  const late = await titlePlan(draft, ready, { keys: early.keys });
  assert.equal(T.lacksClip(late, ready), false);
  assert.deepEqual(
    late.resources.map(V.resourceKey),
    early.resources.map(V.resourceKey)
  );
  assert.deepEqual((await listings(late))[0].hoverClip, clip());
});

test('a clip that had no room does not ask for a new plan each time', async () => {
  const draft = movie({ coverImage: picture(300_000) });
  const large = new Map([[draft.file, clip({ data: mp4(390_000) })]]);
  const plan = await titlePlan(draft, large);
  assert.equal('hoverClip' in (await listings(plan))[0], false);
  assert.equal(T.lacksClip(plan, large), false);
});

// ---------------------------------------------------------------- making one

test('where no clip can be made (here: not a browser), files are published without', async () => {
  const f = file();
  assert.equal(M.canMakeClips(), false);
  assert.equal(await M.makeClip(f, new AbortController().signal), null);
  assert.equal((await M.clipsToPublish([f])).size, 0);
});

/** The decoder settings an encoder hands over (avcC), with a parameter set of each kind. */
const AVCC = new Uint8Array([
  1, 0x42, 0xe0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xe0, 0x1e, 1, 0, 4, 0x68,
  0xce, 0x3c, 0x80,
]);
const never = () => new Promise(() => undefined);

/**
 * A browser with a video of 20 s and an encoder. `stuck`: what of the encoder never answers. Tells
 * what is still held (the video, its object URL, the encoder, pictures), and `clock` is what runs
 * once a second.
 */
function browserWith(t, stuck) {
  const held = new Set();
  const b = { held, clock: null };
  class Video extends EventTarget {
    muted = false;
    style = {};
    duration = 20;
    videoWidth = 1280;
    videoHeight = 720;
    readyState = 4;
    #time = 0;
    #wants = null;
    #plays = null;
    #soon(type) {
      queueMicrotask(() => this.dispatchEvent(new Event(type)));
    }
    set src(url) {
      this.#soon('loadedmetadata');
    }
    get currentTime() {
      return this.#time;
    }
    set currentTime(time) {
      this.#time = time;
      this.#soon('seeked');
    }
    requestVideoFrameCallback(f) {
      this.#wants = f;
    }
    cancelVideoFrameCallback() {
      this.#wants = null;
    }
    async play() {
      this.#plays = setInterval(() => {
        this.#time += 0.1;
        const f = this.#wants;
        this.#wants = null;
        f?.(0, { mediaTime: this.#time });
      });
    }
    pause() {
      clearInterval(this.#plays);
    }
    setAttribute() {}
    removeAttribute() {}
    load() {}
    remove() {
      held.delete(this);
    }
  }
  const { createElement } = document;
  const { createObjectURL, revokeObjectURL } = URL;
  const canvas = {
    getContext: () => ({
      drawImage() {},
      // Half black, half white: a picture worth showing.
      getImageData: () => ({
        data: Uint8Array.from({ length: 32 * 18 * 4 }, (_, i) =>
          i % 8 < 4 ? 0 : 255
        ),
      }),
    }),
  };
  Object.assign(document, {
    hidden: false,
    removeEventListener() {},
    body: { appendChild: (el) => held.add(el) },
    createElement: (tag) => (tag === 'video' ? new Video() : { ...canvas }),
  });
  Object.assign(URL, {
    createObjectURL: () => (held.add('url'), 'blob:1'),
    revokeObjectURL: () => held.delete('url'),
  });
  window.setInterval = (job) => {
    b.clock = job;
  };
  const made = {
    HTMLVideoElement: Video,
    VideoFrame: class {
      constructor(_canvas, { timestamp }) {
        this.timestamp = timestamp;
        held.add(this);
      }
      close() {
        held.delete(this);
      }
    },
    VideoEncoder: class {
      static isConfigSupported = () =>
        stuck === 'isConfigSupported'
          ? never()
          : Promise.resolve({ supported: true });
      state = 'unconfigured';
      constructor({ output }) {
        this.output = output;
        held.add(this);
      }
      configure() {
        this.state = 'configured';
      }
      encode({ timestamp }, { keyFrame }) {
        this.output(
          {
            byteLength: 3,
            timestamp,
            type: keyFrame ? 'key' : 'delta',
            copyTo: (to) => to.set([1, 2, 3]),
          },
          { decoderConfig: { description: AVCC } }
        );
      }
      flush() {
        b.flushing = true;
        return stuck === 'flush' ? never() : Promise.resolve();
      }
      close() {
        this.state = 'closed';
        held.delete(this);
      }
    },
    FileReader: class {
      async readAsDataURL(blob) {
        this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
        this.onload();
      }
    },
  };
  Object.assign(globalThis, made);
  t.after(() => {
    for (const name of Object.keys(made)) delete globalThis[name];
    Object.assign(document, { createElement });
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });
  return b;
}
const until = async (what) => {
  while (!what()) await new Promise((go) => later(go, 5));
};

test('a clip is made of three parts, and nothing of the making stays', async (t) => {
  const b = browserWith(t);
  const f = file();
  const made = await M.makeClip(f, new AbortController().signal);
  assert.deepEqual(
    { ...made, data: '' },
    { v: 1, data: '', at: [3, 9, 15], len: 2, fileSize: SIZE }
  );
  assert.deepEqual(H.clipOf(doc(made)), made);
  assert.deepEqual([...b.held], []);
});

for (const stuck of ['isConfigSupported', 'flush']) {
  test(
    `an encoder whose ${stuck} never answers is let go: after a minute, and with the window`,
    { timeout: 10_000 },
    async (t) => {
      const b = browserWith(t, stuck);
      const waits = () => (stuck === 'flush' ? b.flushing : b.held.size === 2);
      const late = M.makeClip(file(), new AbortController().signal);
      await until(waits);
      assert.ok(b.held.size >= 2, 'the video and its object URL are in use');
      for (let s = 0; s < 60; s++) b.clock();
      assert.equal(await late, null, 'published without a clip');
      assert.deepEqual([...b.held], []);
      b.flushing = false;
      const closed = new AbortController();
      const stopped = M.makeClip(file(), closed.signal);
      await until(waits);
      closed.abort();
      await assert.rejects(stopped, { name: 'AbortError' });
      assert.deepEqual([...b.held], []);
    }
  );
}

// ---------------------------------------------------------------- changing a listing

const published = (over = {}) => ({
  title: 'The night ferry',
  fullDescription: 'As it was',
  videoImage: picture(80_000),
  extracts: [picture(20_000)],
  category: 3,
  subcategory: '',
  code: 'abc12',
  fileSize: SIZE,
  duration: 60,
  hoverClip: clip(),
  someOtherApp: { keeps: ['this'] },
  ...over,
});
const changed = async (raw, patch) =>
  listing(
    await D.listingResource(
      { name: 'Tester', metadataId: 'qtube_vid_ferry_aa_metadata', raw, patch },
      async () => undefined
    )
  );

test('another title or other genres keep the clip, and every field unknown here', async () => {
  const d = await changed(published(), { title: 'The last ferry' });
  assert.deepEqual(d, published({ title: 'The last ferry' }));
  assert.deepEqual(H.clipOf(d), clip());
});

test('a public node takes a listing with a clip, which is larger than one without may be', async () => {
  publicNode = true;
  const raw = published({
    videoImage: picture(300_000),
    hoverClip: clip({ data: mp4(210_000) }),
  });
  assert.ok(H.documentSize(raw) > V.DOCUMENT_BUDGET);
  assert.deepEqual(await changed(raw, { watchNext: [] }), raw);
});

test('a changed listing that is too large with its clip loses the clip, and nothing else', async () => {
  publicNode = true;
  const raw = published({ hoverClip: clip({ data: mp4(300_000) }) });
  const cover = picture(390_000);
  const d = await changed(raw, { videoImage: cover });
  assert.deepEqual(d, H.withoutClip({ ...raw, videoImage: cover }));
  // One that a public node takes neither way is still refused.
  await assert.rejects(
    changed(raw, { videoImage: picture(700_000) }),
    /too big for a public node/
  );
});

const replacement = (over = {}) => ({
  file: file('better.mp4', SIZE + 7),
  duration: 61,
  extracts: [picture(9)],
  readable: true,
  ...over,
});

test('another file: the old clip goes, the new one comes, unknown fields stay', () => {
  const raw = published();
  const without = E.withReplacedVideoFile(raw, raw, replacement(), false);
  assert.equal('hoverClip' in without, false);
  assert.equal(without.fileSize, SIZE + 7);
  assert.deepEqual(without.someOtherApp, raw.someOtherApp);
  const fresh = clip({ fileSize: SIZE + 7, at: [7, 19, 31] });
  const d = E.withReplacedVideoFile(
    raw,
    raw,
    replacement({ hoverClip: fresh }),
    false
  );
  assert.deepEqual(H.clipOf(d), fresh);
  assert.deepEqual(d.someOtherApp, raw.someOtherApp);
  assert.equal(E.filePatchFromDocument(d).hoverClip, false);
  assert.deepEqual(raw, published());
});

test('a movie edited without another file keeps its clip', () => {
  const raw = published({ category: 1 });
  const before = E.draftFromSource({ kind: 'video', raw });
  const d = E.buildEditedVideoDocument(
    raw,
    { ...before, title: 'The last ferry', description: 'Another text' },
    before
  );
  assert.equal(d.title, 'The last ferry');
  assert.deepEqual(d.hoverClip, clip());
  assert.deepEqual(d.someOtherApp, raw.someOtherApp);
});

// ---------------------------------------------------------------- keeping it on this device

const kept = (key) => globalThis.device.get(`qtube-cache-v2/kv:${key}`);
const seen = (n) => ({
  ...published({
    videoReference: {
      name: 'Someone',
      identifier: `qtube_vid_n${n}`,
      service: 'VIDEO',
    },
    category: 1,
  }),
});

test('a card says only that there is a clip; the clip is kept apart and read on its own', async () => {
  onNode.set('qtube_vid_n1_metadata', seen(1));
  const card = await S.card('Someone', 'qtube_vid_n1_metadata');
  assert.equal(card.clip, true);
  assert.equal(JSON.stringify(card).includes('base64'), false);
  const rec = await S.loadMeta('Someone', 'qtube_vid_n1_metadata');
  assert.equal('hoverClip' in rec.raw, false);
  assert.deepEqual(rec.raw.someOtherApp, { keeps: ['this'] });
  assert.equal(
    JSON.stringify(kept('m:Someone/qtube_vid_n1_metadata')).includes(
      'video/mp4;base64'
    ),
    false
  );
  assert.deepEqual(kept('c:Someone/qtube_vid_n1_metadata'), clip());
  assert.deepEqual(
    await S.hoverClip('Someone', 'qtube_vid_n1_metadata'),
    clip()
  );
  assert.equal(askedFor.length, 1);
});

test('no clip, or one that is not what it should be: a card without one', async () => {
  onNode.set('qtube_vid_n2_metadata', { ...seen(2), hoverClip: undefined });
  onNode.set('qtube_vid_n3_metadata', {
    ...seen(3),
    hoverClip: clip({ data: 'https://example.com/a.mp4' }),
  });
  onNode.set('qtube_vid_n4_metadata', { ...seen(4), fileSize: 1 });
  for (const n of [2, 3, 4]) {
    const id = `qtube_vid_n${n}_metadata`;
    assert.equal((await S.card('Someone', id)).clip, false);
    assert.equal(await S.hoverClip('Someone', id), null);
    assert.equal(kept(`c:Someone/${id}`), undefined);
  }
  assert.equal(
    await S.hoverClip('Someone', 'qtube_vid_unknown_metadata'),
    null
  );
});

test('read again after a change, the clip of before goes', async () => {
  const id = 'qtube_vid_n5_metadata';
  onNode.set(id, seen(5));
  assert.equal((await S.card('Someone', id)).clip, true);
  onNode.set(id, { ...seen(5), fileSize: SIZE + 7 });
  await S.loadMeta('Someone', id, { fresh: true });
  assert.equal(await S.hoverClip('Someone', id), null);
  assert.equal(kept(`c:Someone/${id}`), undefined);
});

test('a deleted video leaves no clip behind', async () => {
  const id = 'qtube_vid_n6_metadata';
  onNode.set(id, seen(6));
  await S.card('Someone', id);
  assert.ok(kept(`c:Someone/${id}`));
  S.forgetListing('Someone', id);
  assert.equal(kept(`c:Someone/${id}`), undefined);
});

test('what was kept before clips were known is not asked for again', async () => {
  const old = (raw) => ({
    v: 4,
    title: 'Kept',
    description: '',
    category: 3,
    subcategory: null,
    duration: 60,
    fileSize: SIZE,
    videoRef: { name: 'Someone', identifier: 'x', service: 'VIDEO' },
    poster: null,
    extracts: 0,
    raw,
  });
  const put = (id, v) =>
    globalThis.device.set(`qtube-cache-v2/kv:m:Someone/${id}`, v);
  put('qtube_vid_n7_metadata', old({ code: 'abc12', __updated: 9 }));
  put('qtube_vid_n8_metadata', old({ code: 'abc12', hoverClip: clip() }));
  assert.equal((await S.card('Someone', 'qtube_vid_n7_metadata')).clip, false);
  assert.equal((await S.card('Someone', 'qtube_vid_n8_metadata')).clip, true);
  assert.deepEqual(kept('m:Someone/qtube_vid_n7_metadata').raw, {
    code: 'abc12',
    __updated: 9,
  });
  assert.deepEqual(kept('m:Someone/qtube_vid_n8_metadata').raw, {
    code: 'abc12',
  });
  assert.deepEqual(
    await S.hoverClip('Someone', 'qtube_vid_n8_metadata'),
    clip()
  );
  assert.deepEqual(askedFor, []);
});

test('the movie pages hand the clip they read to the same place, and keep only that there is one', async () => {
  Q.setClipHook(K.keepClip);
  const ref = (n) => ({
    service: 'DOCUMENT',
    name: 'Someone',
    identifier: `qtube_vid_n${n}_metadata`,
    size: 0,
    created: 1,
  });
  onNode.set(ref(9).identifier, seen(9));
  onNode.set(ref(10).identifier, { ...seen(10), hoverClip: undefined });
  const { item } = await Q.hydrateResourceResult(ref(9));
  assert.equal(item.hoverClip, true);
  assert.equal(JSON.stringify(item).includes('video/mp4;base64'), false);
  assert.deepEqual(await S.hoverClip('Someone', ref(9).identifier), clip());
  assert.equal((await Q.hydrateResourceResult(ref(10))).item.hoverClip, false);
  assert.equal(askedFor.length, 2);
  Q.setClipHook(null);
});
