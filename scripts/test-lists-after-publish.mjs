// What was published shows in the lists at once: they are read again, Music and Podcasts too, and
// asked of the node anew also when the same was searched for a moment before.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-lists-after-publish.mjs
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// The app's modules import without extensions: they are compiled with the project's TypeScript as they load.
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
  return { format: 'module', source: outputText, shortCircuit: true };
}`;
register('data:text/javascript,' + encodeURIComponent(hooks), {
  data: { typescript: pathToFileURL(root + 'node_modules/typescript/lib/typescript.js').href },
});

// What the modules touch of a browser. No IndexedDB here: nothing is kept between visits.
// Its timers end with the test.
const timers = [];
const wait = setTimeout;
globalThis.setTimeout = (...a) => (timers.push(wait(...a)), timers.at(-1));
after(() => timers.forEach(clearTimeout));
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout };
globalThis.document = { documentElement: { dataset: {} } };

// The node: what it has now.
let rows = [];
globalThis.fetch = async () => new Response(JSON.stringify(rows), { status: 200, headers: { 'content-type': 'application/json' } });
globalThis.location = { hostname: '127.0.0.1', href: 'http://127.0.0.1/', search: '' };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const at = (p) => pathToFileURL(root + p).href;
const { search } = await import(at('src/qt/lib/core.ts'));
const { playlistChanged, queryClient, videosChanged } = await import(at('src/qt/lib/queries.ts'));

const row = (identifier) => ({ service: 'PLAYLIST', name: 'Me', identifier, size: 900, created: 1 });
const found = async () => (await search({ service: 'PLAYLIST', name: 'Me', limit: 100 })).map((r) => r.identifier);

for (const [what, changed] of [['videos', videosChanged], ['a playlist', () => playlistChanged('Me', 'new')]])
  test(`a search from just before does not answer once ${what} changed`, async () => {
    rows = [row('old')];
    changed();
    assert.deepEqual(await found(), ['old']);
    rows = [row('new'), row('old')];
    assert.deepEqual(await found(), ['old'], 'the same search twice is one request');
    changed();
    assert.deepEqual(await found(), ['new', 'old']);
  });

test('every list that a video can be in is read again', () => {
  const lists = [['feed', 'all'], ['music-videos'], ['podcasts']];
  for (const key of lists) queryClient.setQueryData(key, []);
  videosChanged();
  for (const key of lists) assert.equal(queryClient.getQueryState(key).isInvalidated, true, key[0]);
  queryClient.clear();
});
