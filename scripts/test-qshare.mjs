// Checks what the publish window shares on Q-Share (src/qt/lib/qshare.ts): the documents as Q-Share
// writes them itself, how a share is filed, that Music reads such an album again, what happens to a
// collection that is there already, which files make which share (shareGroups.ts), and what is sent
// in which request, again after a failure too (shareSend.ts). Nothing is published.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-qshare.mjs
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

const Q = await import('../src/qt/lib/qshare.ts');
const G = await import('../src/qt/components/publish/shareGroups.ts');
const { albumFolder } = await import('../src/qt/components/publish/folders.ts');
const S = await import('../src/qt/components/publish/shareSend.ts');
const { resourceKey } = await import('../src/qt/lib/publishVideo.ts');
const { albumFromRow, albumTracks } = await import('../src/qt/lib/music/parse.ts');

const file = (name, size = 1000, type = 'audio/mpeg') => new File([new Uint8Array(size)], name, { type });
const ids = (...list) => () => list.shift() ?? assert.fail('no id left');
const NAME = 'Northfield Films';
const POP = Q.shareFiling('music', { category: 3, genres: [301, 302] }, { sound: true });

// ---------------------------------------------------------------- a share

test('a share is written as Q-Share writes it', () => {
  const [a, b] = [file('a.mp3', 10), file('b.mp3', 20)];
  const thumb = file('thumbnail.webp', 5, 'image/webp');
  const s = Q.buildShare({
    name: NAME,
    title: 'Harbor Lane - Night Boats (1998)',
    text: '2 tracks · 8m.\nStyle: Pop',
    html: '<p>2 tracks</p>',
    filing: POP,
    files: [{ file: a, filename: "01 Don't Go.mp3" }, { file: b, filename: '02 Slow River.mp3' }],
    thumb,
    id: ids('aaaaaa', 'bbbbbb', 'mmmmmm', 'tttttt'),
  });
  const about = {
    action: 'PUBLISH_QDN_RESOURCE',
    name: NAME,
    title: 'Harbor Lane - Night Boats (1998)',
    description: '**cat:3;sub:301;sub2:30102**2 tracks · 8m. Style: Pop',
  };
  assert.deepEqual(s.files, [
    { ...about, service: 'FILE', identifier: 'qshare_file_harbor-lane-night-boats-1998_aaaaaa', filename: '01 Dont Go.mp3', tag1: 'qshare_file_', file: a },
    { ...about, service: 'FILE', identifier: 'qshare_file_harbor-lane-night-boats-1998_bbbbbb', filename: '02 Slow River.mp3', tag1: 'qshare_file_', file: b },
  ]);
  assert.deepEqual(s.thumb, { ...about, service: 'THUMBNAIL', identifier: 'qshare_thumb_harbor-lane-night-boats-1998_tttttt', filename: 'thumbnail.webp', tag1: 'qshare_thumb_', file: thumb });
  assert.deepEqual(s.document, { ...about, service: 'DOCUMENT', identifier: 'qshare_file_harbor-lane-night-boats-1998_mmmmmm_metadata', filename: 'video_metadata.json', tag1: 'qshare_file_' });
  assert.deepEqual(s.body, {
    title: 'Harbor Lane - Night Boats (1998)',
    version: 1,
    fullDescription: '2 tracks · 8m. Style: Pop',
    htmlDescription: '<p>2 tracks</p>',
    commentsId: 'qshare_file__cm_mmmmmm',
    category: '3',
    subcategory: '301',
    subcategory2: '30102',
    files: [
      { filename: "01 Don't Go.mp3", identifier: s.files[0].identifier, name: NAME, service: 'FILE', mimetype: 'audio/mpeg', size: 10 },
      { filename: '02 Slow River.mp3', identifier: s.files[1].identifier, name: NAME, service: 'FILE', mimetype: 'audio/mpeg', size: 20 },
    ],
    thumbnail: { service: 'THUMBNAIL', name: NAME, identifier: s.thumb.identifier },
  });
});

test('a video on Q-Tube is listed, not sent again; two files never get the same identifier', () => {
  const ref = { filename: 'Talk.mp4', identifier: 'qtube_vid_talk_x', name: NAME, service: 'VIDEO', mimetype: 'video/mp4', size: 9 };
  const s = Q.buildShare({ name: NAME, title: '!!!', text: '', html: '', filing: POP, files: [{ ref }, { file: file('a'), filename: 'a' }, { file: file('b'), filename: 'b' }], id: ids('one', 'one', 'two', 'doc') });
  assert.deepEqual(s.files.map((f) => f.identifier), ['qshare_file_share_one', 'qshare_file_share_two']);
  assert.deepEqual(s.body.files[0], ref);
  assert.equal(s.thumb, null);
  assert.ok(!('thumbnail' in s.body));
});

test('identifiers stay within what QDN takes', () => {
  const s = Q.buildShare({ name: NAME, title: 'A very long title of an album that goes on and on '.repeat(5), text: 'x'.repeat(900), html: '', filing: POP, files: [{ file: file('a'), filename: 'a' }] });
  assert.ok(s.document.identifier.length <= 64 && s.document.title.length === 50 && s.body.title.length === 180);
  assert.equal(s.document.description.length, '**cat:3;sub:301;sub2:30102**'.length + 150);
  assert.match(Q.collectionIdentifier(' Ünder the Harbor!  -  Lights ', 'abc123'), /^qshare_collection_nder-the-harbor-lights_abc123$/);
  assert.equal(Q.collectionIdentifier('海', 'abc123'), 'qshare_collection_collection_abc123');
});

test('how it is filed: songs under Music, talks under podcasts, videos by their category', () => {
  const at = (...a) => Object.values(Q.shareFiling(...a)).join('/');
  assert.equal(at('music', { category: 3, genres: [3, 303] }, { sound: true }), '3/301/30112');
  assert.equal(at('music', { category: 3, genres: [] }, { sound: true }), '3/301/');
  // Without a song in it Q-Tube would list an empty album.
  assert.equal(at('music', { category: 3, genres: [301] }, { sound: false }), '4//');
  assert.equal(at('podcast', { category: 12 }, { sound: true }), '3/302/');
  assert.equal(at('podcast', { category: 12 }, { sound: false, interview: true }), '3/315/');
  assert.equal(at('video', { category: 12 }, { sound: false }), '4/412/');
  assert.equal(at('video', { category: 99 }, { sound: false }), '4/499/');
  assert.equal(at('video', { category: 22 }, { sound: false }), '4//');
});

test('Music lists the album as it was published, with its artist, year, songs and kind of music', () => {
  for (const title of ['Harbor Lane - Night Boats (1998)', 'Harbor Lane - Night Boats and All the Other Songs of the Long Winter (1998)']) {
    const s = Q.buildShare({
      name: NAME,
      title,
      text: Q.albumText({ title, tracks: 2, duration: 4321, styles: ['Pop', 'Rock'] }),
      html: '',
      filing: POP,
      files: ['01 Harbor Lane - Slow River', '02 Harbor Lane - Tide'].map((n) => ({ file: file(`${n}.mp3`), filename: `${n}.mp3` })),
      thumb: file('thumbnail.webp', 5, 'image/webp'),
    });
    const d = s.document;
    const album = albumFromRow({ name: NAME, service: 'DOCUMENT', identifier: d.identifier, size: 900, created: 5, metadata: { title: d.title, description: d.description } });
    assert.equal(album.title, title.replace('Harbor Lane - ', ''));
    assert.deepEqual([album.artist, album.year, album.trackCount, album.length], ['Harbor Lane', 1998, 2, '1h 12m']);
    assert.deepEqual([...album.genres], ['pop', 'rock']);
    const { tracks, cover } = albumTracks(s.body, album);
    assert.deepEqual(tracks.map((x) => [x.track, x.title, x.artist]), [[1, 'Slow River', 'Harbor Lane'], [2, 'Tide', 'Harbor Lane']]);
    assert.equal(cover.identifier, s.thumb.identifier);
  }
});

test('names of files have nothing in them that a computer refuses', () => {
  assert.equal(Q.cleanFileName(' AC/DC: "Live"?\n<1> '), 'AC DC Live 1');
});

// ---------------------------------------------------------------- collections

test('a collection that is there already keeps all it has', () => {
  const was = { version: 1, title: 'Songs', description: 'Mine', items: [{ name: 'Other', identifier: 'x', later: 1 }], folders: [{ id: 'f' }], space: 'music', somethingNew: { a: 1 }, created: 1, updated: 2 };
  const shares = [{ name: NAME, identifier: 'one', title: 'not kept' }, { name: 'Other', identifier: 'x' }];
  const now = Q.withShares(Q.readCollection(was), shares, 9);
  assert.deepEqual(now, { ...was, items: [...was.items, { name: NAME, identifier: 'one' }], updated: 9 });
  assert.ok(Q.hasShares(now, shares) && !Q.hasShares(was, shares));
  const d = Q.collectionDocument({ name: NAME, identifier: 'c', body: now, description: 'Mine ~qsn-abcdefghijkm~' });
  assert.deepEqual([d.title, d.description, d.tag1, d.filename], ['Songs', 'Mine ~qsn-abcdefghijkm~', 'qshare_collection_', 'collection.json']);
});

test('a deleted one, and what is none, is not added to', () => {
  for (const x of [null, 'D', { title: 'x' }, { title: 'x', items: [], deleted: true }]) assert.equal(Q.readCollection(x), null);
  assert.deepEqual(Q.newCollection({ title: ' New ', space: 'music', now: 7 }), { version: 1, title: 'New', description: '', items: [], created: 7, updated: 7, space: 'music' });
});

// ---------------------------------------------------------------- which files make which share

let n = 0;
const song = (album, track, artist = 'Harbor Lane', more = {}) => ({ key: `v${++n}`, title: `${artist} - ${track}`, folder: null, song: { artist, album, track: track && 1000 + track, year: 1998 }, ...more });
const titles = (groups) => groups.map((g) => [g.title, g.items.length]);

test('several albums make a share each, called by artist, album and year', () => {
  const items = [song('Night Boats', 1), song('Tides', 1), song('night boats', 2), song('Tides', 2)];
  assert.deepEqual(G.shareModes('music', items), ['album', 'all']);
  assert.deepEqual(titles(G.shareGroups('music', items, null)), [['Harbor Lane - Night Boats (1998)', 2], ['Harbor Lane - Tides (1998)', 2]]);
  assert.deepEqual(titles(G.shareGroups('music', items, 'all')), [['Harbor Lane', 4]]);
  // Nothing to choose with one.
  assert.deepEqual(G.shareModes('music', items.slice(1, 2)), []);
  assert.deepEqual(G.shareModes('music', [items[0], items[2]]), []);
});

test('an album of many artists goes by its name; loose songs are one share', () => {
  const items = [song('Best of the Bay', 1, 'Ada'), song('Best of the Bay', 2, 'Bo'), song(null, null, 'Cy'), song(null, null, 'Di')];
  assert.deepEqual(titles(G.shareGroups('music', items, null)), [['Best of the Bay (1998)', 2], ['', 2]]);
  assert.deepEqual(titles(G.shareGroups('music', items.slice(2), null)), [['', 2]]);
  assert.deepEqual(titles(G.shareGroups('music', items.slice(2), 'each')), [['Cy - null', 1], ['Di - null', 1]]);
});

test('the folder names an album without tags, and tells two of the same name apart', () => {
  const untagged = (folder) => song(null, null, null, { folder, song: { artist: null, album: null, track: null, year: null } });
  assert.deepEqual(titles(G.shareGroups('music', [untagged('Demo 1'), untagged('Demo 2'), untagged('Demo 1')], null)), [['Demo 1', 2], ['Demo 2', 1]]);
  const hits = (artist, folder, ...tracks) => tracks.map((x) => song('Greatest Hits', x, artist, { folder }));
  const two = [...hits('Ada', 'Ada', 1, 2), ...hits('Bo', 'Bo', 1, 2)];
  assert.deepEqual(titles(G.shareGroups('music', two, null)), [['Ada - Greatest Hits (1998)', 2], ['Bo - Greatest Hits (1998)', 2]]);
  assert.equal(new Set(G.shareGroups('music', two, null).map((g) => g.key)).size, 2);
  assert.equal(G.shareGroups('music', [...hits('Ada', 'CD1', 1, 2), ...hits('Ada', 'CD2', 1)], null).length, 1);
  assert.equal(albumFolder('Harbor Lane/Night Boats/CD 1/01.mp3'), 'Night Boats');
  assert.equal(albumFolder('/Night Boats/01.mp3'), 'Night Boats');
  assert.equal(albumFolder('01.mp3'), null);
});

test('episodes are a share each, and their show names the collection', () => {
  const items = [song('The Bay Show', 1), song('The Bay Show', 2)];
  assert.deepEqual(G.shareModes('podcast', items), ['each', 'all']);
  assert.deepEqual(titles(G.shareGroups('podcast', items, null)), [['Harbor Lane - 1', 1], ['Harbor Lane - 2', 1]]);
  assert.equal(G.seriesName('podcast', items), 'The Bay Show');
  assert.equal(G.seriesName('music', items), 'Harbor Lane');
  // A choice from another kind of publish that is not one here.
  assert.equal(G.shareGroups('podcast', items, 'album').length, 2);
});

test('files of an album are numbered as its tracks', () => {
  const nums = (...tracks) => G.trackNumbers(tracks.map((x) => ({ song: { track: x } })));
  assert.deepEqual(nums(1003, 1005, 1011), ['03', '05', '11']);
  assert.deepEqual(nums(1001, 2001), ['01', '02']);
  assert.deepEqual(nums(1001, null), [null, null]);
  assert.deepEqual(nums(1001), [null]);
});

// ---------------------------------------------------------------- sending

const share = (title, files) => {
  const s = Q.buildShare({ name: NAME, title, text: '', html: '', filing: POP, files: Array.from({ length: files }, (_, i) => ({ file: file(`${i}.mp3`), filename: `${i}.mp3` })), thumb: file('t.webp', 9, 'image/webp') });
  return S.plannedShare(s, null, files);
};
const intoNew = { isNew: true, identifier: 'qshare_collection_new_1', title: 'New', body: Q.newCollection({ title: 'New', space: null, now: 1 }) };
const intoOld = { isNew: false, identifier: 'qshare_collection_old_1', title: 'Old', body: null };

/** Runs one try; `answers` in turn (none: went through). */
async function send(state, answers = [], more = {}) {
  let s = state;
  const asked = [];
  let made = null;
  await S.sendShares({
    get: () => s,
    set: (x) => (s = x),
    mayGoOn: async () => true,
    room: async () => true,
    publish: async (resources, onStatus) => {
      asked.push(resources);
      const answer = answers.shift() ?? { ok: true };
      for (const r of answer.reported ?? []) onStatus(resourceKey(resources[r]), { processed: true, chunks: 1, totalChunks: 1 });
      return typeof answer.fail === 'number' ? { ok: false, failed: { [resourceKey(resources[answer.fail])]: 'No space' }, message: '' } : answer;
    },
    lookUp: async () => ({ found: new Set(), unknown: [] }),
    collectionNow: async () => ({ body: { version: 1, title: 'Old', items: [{ name: 'Other', identifier: 'x' }], updated: 1 }, description: 'Old ones' }),
    onCollection: (id, body) => (made = { id, body }),
    ...more,
  });
  return { s, asked, made };
}
const kinds = (asked) => asked.map((r) => r.map((x) => x.service[0]).join(''));
const bodyOf = (r) => JSON.parse(Buffer.from(r.data64, 'base64').toString());

test('two albums and a new collection go in one request, the collection last', async () => {
  const plan = { name: NAME, shares: [share('One', 3), share('Two', 2)], collection: intoNew };
  const { s, asked, made } = await send(S.newShareState(plan));
  assert.deepEqual(kinds(asked), ['FFFTDFFTDD']);
  assert.deepEqual(bodyOf(asked[0].at(-1)).items, plan.shares.map((x) => ({ name: NAME, identifier: x.identifier })));
  assert.equal(made.id, intoNew.identifier);
  assert.ok(S.isShareDone(s) && !s.busy && !s.note);
  assert.deepEqual(S.shareRequests(s), []);
});

test('at most twenty in a request; a collection that is there goes alone, as it is now', async () => {
  const plan = { name: NAME, shares: [share('One', 19), share('Two', 5)], collection: intoOld };
  const { s, asked, made } = await send(S.newShareState(plan));
  assert.deepEqual(kinds(asked), ['F'.repeat(19), 'TDFFFFFTD', 'D']);
  assert.ok(asked.every((r) => r.length <= 20));
  assert.equal(asked[2][0].description, 'Old ones');
  assert.deepEqual(made.body.items.map((x) => x.identifier), ['x', ...plan.shares.map((x) => x.identifier)]);
  assert.ok(S.isShareDone(s));
});

test('a file that fails holds back its share and the place in the collection, and only that is sent again', async () => {
  const plan = { name: NAME, shares: [share('One', 25), share('Two', 1)], collection: intoOld };
  const first = await send(S.newShareState(plan), [{ fail: 4 }]);
  assert.deepEqual(kinds(first.asked), ['F'.repeat(20), 'FFFFFTFTD', 'D']);
  assert.deepEqual(first.made.body.items.map((x) => x.identifier), ['x', plan.shares[1].identifier]);
  assert.ok(!S.isShareDone(first.s) && S.isShareBegun(first.s));
  assert.equal(first.s.plan.shares[0].document.identifier, plan.shares[0].identifier);
  const again = await send(first.s, [], { collectionNow: async () => ({ body: first.made.body, description: null }) });
  assert.deepEqual(kinds(again.asked), ['FD', 'D']);
  assert.equal(resourceKey(again.asked[0][0]), resourceKey(first.asked[0][4]));
  assert.deepEqual(again.made.body.items.map((x) => x.identifier), ['x', plan.shares[1].identifier, plan.shares[0].identifier]);
  assert.ok(S.isShareDone(again.s));
});

test('declined: nothing more is sent, and all of it goes the next time', async () => {
  const plan = { name: NAME, shares: [share('One', 21)], collection: intoNew };
  const { s, asked } = await send(S.newShareState(plan), [{ ok: false, cancelled: true, failed: {}, message: '' }]);
  assert.equal(asked.length, 1);
  assert.ok(!S.isShareBegun(s) && s.note.tone === 'info');
  assert.deepEqual(kinds((await send(s)).asked), ['F'.repeat(20), 'FTDD']);
});

test('no answer in time: what QDN lists is not sent twice, and nothing is when the node cannot say', async () => {
  const plan = { name: NAME, shares: [share('One', 2)], collection: intoNew };
  const { s } = await send(S.newShareState(plan), [{ ok: false, timedOut: true, failed: {}, message: 'timeout', reported: [0] }]);
  assert.equal(s.unsure.length, 3);
  const cannot = await send(s, [], { lookUp: async (r) => ({ found: new Set(), unknown: r.map(resourceKey) }) });
  assert.equal(cannot.asked.length, 0);
  assert.equal(cannot.s.note.tone, 'danger');
  const found = await send(cannot.s, [], { lookUp: async (r) => ({ found: new Set(r.slice(0, 2).map(resourceKey)), unknown: [] }) });
  assert.deepEqual(kinds(found.asked), ['DD']);
  assert.ok(S.isShareDone(found.s));
});

test('a collection that cannot be read leaves the shares published, and is tried again alone', async () => {
  const plan = { name: NAME, shares: [share('One', 1)], collection: intoOld };
  const { s, asked } = await send(S.newShareState(plan), [], { collectionNow: async () => { throw new Error('Not here'); } });
  assert.deepEqual(kinds(asked), ['FTD']);
  assert.equal(s.note.text, 'Not here');
  assert.deepEqual(kinds((await send(s)).asked), ['D']);
});

test('nothing is sent once the window is closing', async () => {
  const { asked } = await send(S.newShareState({ name: NAME, shares: [share('One', 1)], collection: null }), [], { mayGoOn: async () => false });
  assert.equal(asked.length, 0);
});
