// Checks several Revs posted together (src/qt/lib/revSet.ts and publishRevs in src/qt/lib/rev.ts):
// what each says of its place, as Torq writes and reads it, what is sent in which request, and that
// posting again after trouble sends only what is missing, under the same identifiers. Nothing is
// published.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-several-revs.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// The app's modules import without extensions and use TypeScript that type stripping does not
// take: they are compiled with the project's TypeScript as they load.
const hooks = `
import { readFile } from 'node:fs/promises';
let ts;
export async function initialize(data) { ts = (await import(data.typescript)).default; }
export async function resolve(specifier, context, next) {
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
  if (!/\\.tsx?$/.test(url) || url.includes('/node_modules/')) return next(url, context);
  const source = await readFile(new URL(url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: url,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  return { format: 'module', source: outputText.replaceAll('import.meta.env', '({ BASE_URL: "/", DEV: false })'), shortCircuit: true };
}`;
register('data:text/javascript,' + encodeURIComponent(hooks), {
  data: { typescript: pathToFileURL(root + 'node_modules/typescript/lib/typescript.js').href },
});

const stored = new Map();
const on = { addEventListener() {}, removeEventListener() {} };
globalThis.window = { ...on, setTimeout, clearTimeout, setInterval, clearInterval, matchMedia: () => ({ matches: false, ...on }), location: new URL('http://127.0.0.1/') };
globalThis.location = window.location;
globalThis.document = { ...on, visibilityState: 'visible', hidden: false, documentElement: { dataset: {}, lang: 'en', style: {} } };
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) };
window.localStorage = globalThis.localStorage;
// A browser store that never answers.
globalThis.indexedDB = { open: () => ({}) };

const S = await import('../src/qt/lib/revSet.ts');
const R = await import('../src/qt/lib/rev.ts');
const service = await import('../src/qt/lib/service.ts');

/** A made-up account named Ada, and a node with nothing on it. */
globalThis.fetch = async (url) => {
  const said = /names\/primary/.test(url) ? { name: 'Ada' } : /names\/address/.test(url) ? [{ name: 'Ada' }] : [];
  return new Response(JSON.stringify(said), { headers: { 'content-type': 'application/json' } });
};
globalThis.qortalRequest = async (r) => (r.action === 'GET_USER_ACCOUNT' ? { address: 'QmadeUpAddress', publicKey: 'key' } : {});
assert.equal((await service.signIn())?.primaryName, 'Ada');
// The app's timers go on for as long as it is open.
after(() => setImmediate(() => process.exit()));

const clip = (n, caption = '') => ({
  caption,
  prepared: {
    identifier: `${R.REV_PREFIX}${String(n).padStart(15, 'A')}-v1`,
    file: new File(['x'], 'rev.mp4', { type: 'video/mp4' }),
    mimeType: 'video/mp4', width: 360, height: 640, durationMs: 1000 * n,
    frame: { background: 'blur', media: { x: 540, y: 960, scale: 1, rotation: 0 } },
    poster: new Blob(['p'], { type: 'image/webp' }), posterUrl: '', videoUrl: '',
  },
});
const clips = (n) => Array.from({ length: n }, (_, i) => clip(i + 1));

test('a place in a set, as Torq reads it', async () => {
  const place = { batchId: S.newRevSetId(1767000000000), batchIndex: 2 };
  assert.equal(place.batchId, (1767000000000).toString(36));
  assert.equal(await R.revDescription(42000, [], ['#Sea'], place), `rv1;v;42000;${place.batchId}.2,~#sea~`);
  assert.deepEqual(R.parseRevDescription(await R.revDescription(42000, ['Ada'], ['#sea'], place)), { video: true, durationMs: 42000, ...place });
  // One Rev on its own says nothing of a set, as before.
  assert.equal(await R.revDescription(42000, [], []), 'rv1;v;42000');
  for (const batchId of ['', 'Not A Set!', 'x'.repeat(12)]) assert.equal(S.placeText({ batchId, batchIndex: 0 }), '');
});

test('six in a request, and only what is not posted yet', () => {
  const revs = clips(10).map((c) => c.prepared);
  assert.deepEqual(S.revRequests(revs, new Set()).map((r) => r.length), [6, 4]);
  assert.deepEqual(S.revRequests(revs, new Set(revs.slice(0, 6).map((r) => r.identifier))), [revs.slice(6)]);
  assert.ok(3 * S.REVS_IN_REQUEST <= 20);
});

test('one moved earlier or later', () => {
  assert.deepEqual(S.movedBy([1, 2, 3], 2, -1), [1, 3, 2]);
  assert.deepEqual(S.movedBy([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(S.movedBy([1, 2, 3], 0, -1), [1, 2, 3]);
});

/** Posts them; `answers` in turn: an error to throw, or nothing. */
async function post(revs, { answers = [], ...how } = {}) {
  const asked = [];
  const told = [];
  globalThis.qortalRequest = async (r) => {
    if (r.action !== 'PUBLISH_MULTIPLE_QDN_RESOURCES') return {};
    asked.push(r.resources);
    const answer = answers.shift();
    if (answer) throw answer;
    return [];
  };
  const error = await R.publishRevs(revs, { setId: 'set1', onDone: (ids) => told.push(...ids), ...how }).then(() => null, (e) => e);
  return { asked, told, error };
}
const kinds = (asked) => asked.map((r) => r.map((x) => x.service[0]).join(''));
const docs = (asked) => asked.flat().filter((x) => x.service === 'DOCUMENT');

test('a set goes files first, then its documents in order', async () => {
  const { asked, told, error } = await post([clip(1, 'One #sea'), clip(2), clip(3)]);
  assert.equal(error, null);
  assert.deepEqual(kinds(asked), ['VIVIVIDDD']);
  assert.deepEqual(docs(asked).map((d) => d.description), ['rv1;v;1000;set1.0,~#sea~', 'rv1;v;2000;set1.1', 'rv1;v;3000;set1.2']);
  assert.deepEqual(told, clips(3).map((c) => c.prepared.identifier));
  // They show at once, together and in their order.
  assert.deepEqual(R.useRevs.getState().revs.filter((r) => r.batchId === 'set1').map((r) => r.batchIndex).sort(), [0, 1, 2]);
});

test('one alone is what it always was', async () => {
  const { asked } = await post([clip(1)]);
  assert.deepEqual(kinds(asked), ['VID']);
  assert.equal(docs(asked)[0].description, 'rv1;v;1000');
});

test('the second request declined: posting again sends only that one, in the same places', async () => {
  const revs = clips(8);
  const first = await post(revs, { answers: [null, new Error('User declined request')] });
  assert.deepEqual(kinds(first.asked), ['VI'.repeat(6) + 'DDDDDD', 'VIVIDD']);
  assert.equal(first.told.length, 6);
  assert.equal(first.error.revSent, true);
  const again = await post(revs, { done: new Set(first.told) });
  assert.deepEqual(again.asked.map((r) => r.map((x) => x.identifier)), [first.asked[1].map((x) => x.identifier)]);
  assert.deepEqual(docs(again.asked).map((d) => d.description), ['rv1;v;7000;set1.6', 'rv1;v;8000;set1.7']);
});

test('declined at once: nothing is posted, and it does not say otherwise', async () => {
  const { told, error } = await post(clips(2), { answers: [new Error('User declined request')] });
  assert.deepEqual(told, []);
  assert.ok(!error.revSent);
});
