// Checks linking a video that is on QDN already: what a pasted link is of, which files are offered and
// in what order, and what is published (a listing that names the file where it is, and never the file).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-link-video.mjs   (Node 22.6 or newer)
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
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
  return { format: 'module', source: outputText, shortCircuit: true };
}`;
register('data:text/javascript,' + encodeURIComponent(hooks), {
  data: { typescript: pathToFileURL(root + 'node_modules/typescript/lib/typescript.js').href },
});
const stored = new Map();
globalThis.window = { addEventListener() {}, removeEventListener() {} };
globalThis.document = { documentElement: { dataset: {} } };
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) };
globalThis.DOMParser = class {
  parseFromString(html) {
    return { body: { textContent: html.replace(/<[^>]*>/g, ' ') } };
  }
};

const { fileOfLink, filesToLink, linkedFile, listingOfFile, looksLikeLink, titleOfFile } = await import('../src/qt/lib/linkVideo.ts');
const { buildLinked, buildPlan, newVideoKeys, playlistBody, playlistResource, resourceKey } = await import('../src/qt/lib/publishVideo.ts');
const read = (r) => JSON.parse(Buffer.from(r.data64, 'base64').toString('utf8'));

test('a link to a file, in each of the ways it is written', () => {
  const file = { name: 'Northfield Films', identifier: 'some_app_clip-1' };
  for (const link of [
    'qortal://VIDEO/Northfield%20Films/some_app_clip-1',
    '  qortal://VIDEO/Northfield Films/some_app_clip-1/ ',
    'http://127.0.0.1:12391/arbitrary/VIDEO/Northfield%20Films/some_app_clip-1?async=true',
    '/arbitrary/VIDEO/Northfield%20Films/some_app_clip-1',
    'VIDEO/Northfield Films/some_app_clip-1',
  ])
    assert.deepEqual(fileOfLink(link), file, link);
});

test('a link to a video of the app is one to its listing', () => {
  const want = { name: 'Northfield Films', listing: 'qtube_vid_boats_abc123_metadata' };
  for (const link of [
    'qortal://APP/Q-Tube/video/Northfield%20Films/qtube_vid_boats_abc123_metadata',
    'qortal://APP/Q-Tube/music/video/Northfield%20Films/qtube_vid_boats_abc123_metadata?t=20',
    'qortal://APP/Q-Tube/video/Northfield%20Films/qtube_vid_boats_abc123_metadata/some-comment',
  ])
    assert.deepEqual(fileOfLink(link), want, link);
});

test('words, other links and broken ones are of no file', () => {
  for (const text of ['', 'boats', 'my video/part one/two', 'the VIDEO/of a/day', 'qortal://APP/Q-Tube', 'qortal://VIDEO/OnlyAName', 'https://example.org/watch?v=1', 'qortal://VIDEO/%E0%A4%A/x'])
    assert.equal(fileOfLink(text), null, text);
  assert.ok(looksLikeLink(' qortal://APP/Q-Tube'));
  assert.ok(!looksLikeLink('boats'));
});

const row = (name, identifier, more = {}) => ({ service: 'VIDEO', name, identifier, size: 5000, created: 1, ...more });

test('your own files come first, those that are not on Q-Tube before the others; each once', () => {
  const rows = [
    row('Other', 'x1'),
    row('Me', 'qtube_vid_old_aaaaaa'),
    row('Me', 'some_app_clip'),
    row('me', 'some_app_clip'),
    row('Hidden One', 'x2'),
    row('Other', 'deleted', { size: 4 }),
    row('Other', 'x3', { service: 'DOCUMENT' }),
    row('Me', 'qtube_vid_lost_bbbbbb'),
    { ...row('Other', ''), identifier: undefined },
  ];
  const got = filesToLink(rows, { own: 'ME', listed: new Set(['qtube_vid_old_aaaaaa_metadata']), hidden: (n) => n === 'Hidden One' });
  assert.deepEqual(got.map((r) => r.identifier), ['some_app_clip', 'qtube_vid_lost_bbbbbb', 'qtube_vid_old_aaaaaa', 'x1']);
  assert.deepEqual(filesToLink(rows.slice(0, 3)).map((r) => r.identifier), ['x1', 'qtube_vid_old_aaaaaa', 'some_app_clip'], 'without a name: as the node lists them');
});

test('the listing of a file, its name and what is said of it', () => {
  assert.equal(listingOfFile('qtube_vid_a_b'), 'qtube_vid_a_b_metadata');
  assert.equal(listingOfFile('some_app_clip'), null);
  assert.equal(titleOfFile(row('Me', 'clip', { metadata: { title: ' Boats ' } })), 'Boats');
  assert.equal(titleOfFile(row('Me', 'clip')), 'clip');
  assert.deepEqual(linkedFile(row('Me', 'clip', { metadata: { mimeType: 'Video/WebM' } })), { name: 'Me', identifier: 'clip', size: 5000, type: 'video/webm' });
  assert.equal(linkedFile(row('Me', 'clip', { metadata: { mimeType: 'application/octet-stream' } })).type, '');
});

const picture = 'data:image/webp;base64,AAAA';
const linked = { name: 'Other Studio', identifier: 'some_app_clip', size: 7654321, type: 'video/webm' };
const video = { title: 'Harbor at Night', description: 'Boats.\nAnd lights.', cover: picture, extracts: [picture, picture], duration: 61.5 };
const keys = { identifier: 'qtube_vid_harbor-at-night_abc123', id: 'abc123', code: 'zz9' };
const about = { name: 'Northfield Films', category: 1, subcategory: null, playlist: { kind: 'none' } };

test('only a listing is published, and it names the file where it is', () => {
  const plan = buildLinked({ ...about, video: { ...video, keys }, file: linked });
  assert.equal(plan.playlist, null);
  assert.equal(plan.document.service, 'DOCUMENT');
  assert.equal(plan.document.name, 'Northfield Films');
  assert.equal(plan.document.identifier, 'qtube_vid_harbor-at-night_abc123_metadata');
  assert.equal(plan.document.file, undefined);
  const doc = read(plan.document);
  assert.deepEqual(doc.videoReference, { name: 'Other Studio', identifier: 'some_app_clip', service: 'VIDEO' });
  assert.equal(doc.fileSize, 7654321);
  assert.equal(doc.videoType, 'video/webm');
  assert.equal(doc.filename, 'Harbor at Night.webm');
  assert.equal(doc.commentsId, 'qtube_vid__cm_abc123');
  assert.equal(doc.duration, 61.5);
  assert.match(plan.document.description, /^\*\*category:1;subcategory:;code:zz9\*\*Boats\./);
});

test('but for the file, the listing is the one a video published from a file has', () => {
  const file = new File(['x'.repeat(10)], 'harbor.webm', { type: 'video/webm' });
  const one = buildPlan({ ...about, videos: [{ ...video, file, keys }] }).videos[0];
  const own = { name: about.name, identifier: keys.identifier, size: 10, type: 'video/webm' };
  const other = buildLinked({ ...about, video: { ...video, keys }, file: own });
  assert.deepEqual(read(other.document), read(one.document));
  assert.deepEqual({ ...other.document, data64: '' }, { ...one.document, data64: '' });
});

test('a file whose type nobody knows is published as MP4', () => {
  const doc = read(buildLinked({ ...about, video: { ...video, keys: newVideoKeys('x') }, file: { ...linked, type: '' } }).document);
  assert.equal(doc.videoType, 'video/mp4');
  assert.equal(doc.filename, 'Harbor at Night.mp4');
});

test('it goes into a playlist: a new one, or after what one lists', () => {
  const made = buildLinked({ ...about, video: { ...video, keys }, file: linked, playlist: { kind: 'new', title: 'Harbors', description: '', cover: picture } });
  assert.deepEqual(playlistBody(made, [made]).videos, [{ identifier: made.metadataId, service: 'DOCUMENT', name: 'Northfield Films', code: 'zz9' }]);
  const before = { identifier: 'qtube_vid_a_b_metadata', service: 'DOCUMENT', name: 'Northfield Films', code: 'a1' };
  const more = buildLinked({ ...about, video: { ...video, keys }, file: linked, playlist: { kind: 'existing', identifier: 'qtube_playlist_h_1', doc: { title: 'Harbors', videos: [before], mark: 7 } } });
  const sent = playlistResource(more, [more]);
  assert.equal(resourceKey(sent), 'PLAYLIST/Northfield Films/qtube_playlist_h_1');
  const doc = read(sent);
  assert.deepEqual(doc.videos.map((v) => v.identifier), [before.identifier, more.metadataId]);
  assert.equal(doc.mark, 7, 'what other apps keep in it stays');
});

test('without a title, a picture or a name nothing is made', () => {
  const make = (v, more = {}) => () => buildLinked({ ...about, ...more, video: { ...video, keys, ...v }, file: linked });
  assert.throws(make({ title: ' ' }));
  assert.throws(make({ cover: '' }));
  assert.throws(make({}, { name: ' ' }));
});
