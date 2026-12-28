// Songs in a playlist (src/qt/lib/playlistSongs.ts): how a body keeps them, in which order they and
// the videos play, what a body made by a stranger or changed by an older version gives, that every
// way a playlist is published again keeps them and their places, and how much of the player's queue
// is saved.
// The node, Hub and the page are made up here; nothing is published.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-playlist-songs.mjs   (Node 22.6 or newer)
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
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.DOMParser = class {
  parseFromString(html) {
    return { body: { textContent: html.replace(/<[^>]*>/g, ' ') } };
  }
};
/** The playlists the node has, by identifier; it knows nothing else. */
const onNode = new Map();
globalThis.fetch = async (url) => {
  const { pathname, searchParams } = new URL(url, 'http://node');
  const id = searchParams.get('identifier') ?? pathname.split('/').at(-1);
  const known = onNode.get(id);
  if (pathname.endsWith('/resources/search'))
    return Response.json(known ? [known.row] : []);
  return known ? Response.json(known.doc) : new Response('', { status: 404 });
};
/** What Hub was asked to publish: the resources of each request. */
const sent = [];
globalThis.qortalRequest = async ({ action, resources }) => {
  if (action !== 'PUBLISH_MULTIPLE_QDN_RESOURCES') return false;
  sent.push(resources);
  return true;
};

const at = (p) => pathToFileURL(root + p).href;
const P = await import(at('src/qt/lib/playlistSongs.ts'));
const D = await import(at('src/qt/components/playlist/playlistDoc.ts'));
const V = await import(at('src/qt/lib/publishVideo.ts'));
const T = await import(at('src/qt/lib/publishTitle.ts'));
const S = await import(at('src/qt/lib/service.ts'));
const G = await import(at('src/qt/lib/genres.ts'));
const { parsePlaylistDocument } = await import(at('src/qt/lib/subscreen/utils/qdnParse.ts'));
const { songOfVideo } = await import(at('src/qt/lib/music/videoSong.ts'));

// ---------------------------------------------------------------- made up

const ear = (n, more) => ({
  source: 'earbump',
  service: 'AUDIO',
  name: 'Tone Publisher',
  identifier: `earbump_song_tune-${n}_aBcD${String(n).padStart(4, '0')}`,
  title: `Tune ${n}`,
  ...more,
});
const track = (n) => ({
  source: 'qshare',
  service: 'FILE',
  name: 'Share Publisher',
  identifier: `track_${n}`,
  title: `Track ${n}`,
  artist: 'The Lanterns',
  album: 'Night Trains',
  albumKey: 'Share Publisher/qshare_file_nights_Ab12_metadata',
  track: n,
  cover: { service: 'THUMBNAIL', name: 'Share Publisher', identifier: 'cover_1' },
});
const clip = (n, more) => ({
  identifier: `qtube_vid_clip-${n}_Ab${n}_metadata`,
  service: 'DOCUMENT',
  name: 'Clip Publisher',
  code: `code${n}`,
  ...more,
});
/** v1 s1 s2 v2 v3 s3 */
const songs = [
  { at: 1, ...ear(1) },
  { at: 1, ...track(2) },
  { at: 3, ...ear(3) },
];
const body = (more) => ({
  title: 'Evenings',
  version: 1,
  description: 'Mixed',
  htmlDescription: '<p>Mixed</p>',
  videos: [clip(1), clip(2), clip(3)],
  songs,
  commentsId: 'qtube_playlist__cm_Ab12cd',
  category: 3,
  subcategory: '',
  ...more,
});
/** What a body lists, short: "v1 s1 …". */
const short = (b) =>
  P.mixed(
    ...Object.values(P.readPlaces(b, (v) => (v?.identifier ? v : null)))
  )
    .map((x) =>
      'song' in x
        ? `s${/(\d+)(_aBcD\d+)?$/.exec(x.song.identifier.replace(/_aBcD\d+$/, ''))[1]}`
        : `v${/clip-(\d+)/.exec(x.video.identifier)?.[1] ?? '?'}`
    )
    .join(' ');
const source = (doc, identifier = 'qtube_playlist_evenings_Ab12cd') => ({
  name: 'Tester',
  identifier,
  removed: false,
  doc,
  row: { name: 'Tester', title: doc.title, description: V.playlistHeader({ ...doc, videos: doc.videos.filter((v) => v?.code), text: 'Mixed' }), created: 1, updated: null },
});
const decode = (r) => JSON.parse(Buffer.from(r.data64, 'base64').toString('utf8'));

// ---------------------------------------------------------------- the format

test('songs play before the video of their place, in the order of the array', () => {
  assert.equal(short(body()), 'v1 s1 s2 v2 v3 s3');
  assert.equal(short(body({ songs: [{ at: 0, ...ear(9) }, ...songs] })), 's9 v1 s1 s2 v2 v3 s3');
  // Written in another order: the places count.
  assert.equal(short(body({ songs: [songs[2], songs[1], songs[0]] })), 'v1 s2 s1 v2 v3 s3');
});

test('a body goes through as it was, whatever else it has', () => {
  const doc = body({ year: 2025, songs: songs.map((s) => ({ ...s, later: { a: 1 } })) });
  assert.deepEqual(P.withPlaces(doc, P.placesOf(doc)), doc);
  const plain = body();
  delete plain.songs;
  assert.deepEqual(P.withPlaces(plain, P.placesOf(plain)), plain);
  // The key goes with the last song.
  assert.ok(!('songs' in P.withPlaces(body(), P.placesOf(body()).filter((p) => 'video' in p))));
});

test('a place that is none is the end', () => {
  for (const place of [3, 4, 1e9, -1, 1.5, '1', null, undefined, NaN, {}, []])
    assert.equal(short(body({ songs: [{ ...ear(7), at: place }] })), 'v1 v2 v3 s7', String(place));
  // And it is written as the place it is.
  const doc = P.addVideos(body({ songs: [{ ...ear(7), at: 99 }] }), [clip(4)]);
  assert.deepEqual(doc.songs, [{ at: 3, ...ear(7) }]);
  assert.equal(short(doc), 'v1 v2 v3 s7 v4');
});

test('an older version that took videos out or added some leaves every song playable', () => {
  assert.equal(short(body({ videos: [clip(1)] })), 'v1 s1 s2 s3');
  assert.equal(short(body({ videos: [] })), 's1 s2 s3');
  assert.equal(short(body({ videos: [clip(1), clip(2), clip(3), clip(4)] })), 'v1 s1 s2 v2 v3 s3 v4');
});

test('entries that are no videos keep their number: the places count all of them', () => {
  const doc = body({ videos: [clip(1), { junk: true }, null, clip(3)], songs: [{ at: 2, ...ear(1) }, { at: 3, ...ear(2) }] });
  const { videos, songs: read } = P.readPlaces(doc, (v) => (v?.identifier ? v : null));
  assert.equal(videos.length, 2);
  assert.deepEqual(read.map((s) => s.at), [1, 1]);
  assert.equal(short(doc), 'v1 s1 s2 v3');
});

test('bodies without songs, and broken ones', () => {
  for (const doc of [null, undefined, {}, { videos: 'x', songs: 'y' }, { songs: {} }, { videos: {}, songs: 5 }])
    assert.deepEqual(P.readPlaces(doc, (v) => v), { videos: [], songs: [] });
  assert.equal(short({ videos: [clip(1)] }), 'v1');
  assert.equal(short({ songs: [{ at: 0, ...ear(1) }] }), 's1');
});

test('only songs that can be one of Music are read', () => {
  const good = P.songOfEntry({ at: 0, ...ear(1) });
  assert.equal(good.key, `AUDIO/Tone Publisher/${ear(1).identifier}`);
  assert.deepEqual(good.cover, { service: 'THUMBNAIL', name: 'Tone Publisher', identifier: ear(1).identifier });
  const bad = [
    null, 'x', [], 5,
    { ...ear(1), source: 'qtube' }, { ...ear(1), source: 'other' }, { ...ear(1), source: undefined },
    { ...ear(1), service: 'VIDEO' }, { ...ear(1), service: 'FILE' }, { ...track(1), service: 'APP' }, { ...track(1), service: 'THUMBNAIL' },
    { ...ear(1), identifier: 'qtube_vid_x' }, { ...ear(1), source: 'qmusic' }, { ...ear(1), identifier: undefined },
    { ...ear(1), identifier: `earbump_song_${'x'.repeat(80)}` }, { ...track(1), identifier: '../../admin' }, { ...track(1), identifier: 'a?b' }, { ...track(1), identifier: 'a%2Fb' },
    { ...track(1), identifier: '..' }, { ...track(1), identifier: '.' },
    { ...ear(1), name: '' }, { ...ear(1), name: '..' }, { ...ear(1), name: 'x'.repeat(41) }, { ...ear(1), name: 7 },
  ];
  for (const x of bad) assert.equal(P.songOfEntry(x), null, JSON.stringify(x));
});

test('what a song says is cleaned, and has a longest length', () => {
  const s = P.songOfEntry({ ...track(1), title: `a\u0000b\n\u202e${'c'.repeat(5000)}`, artist: { a: 1 }, album: ' ', albumKey: 'x/../y', track: -4, cover: { service: 'APP', name: 'x', identifier: 'y' } });
  assert.ok(s.title.length <= 160 && s.title.startsWith('a b c'));
  assert.equal(s.artist, null);
  assert.equal(s.album, null);
  assert.ok(!('albumKey' in s) && !('track' in s));
  assert.equal(s.cover, null);
  // Without a title it is called after its identifier.
  assert.equal(P.songOfEntry({ ...ear(1), title: undefined }).title, 'Tune 1');
  assert.equal(P.songOfEntry({ ...track(3) }).albumKey, track(3).albumKey);
  assert.equal(P.songOfEntry({ ...track(3), albumKey: 'Share Publisher/something_else' }).albumKey, undefined);
});

test('a very long list is read up to a thousand songs', () => {
  const many = Array.from({ length: 30_000 }, (_, i) => ({ at: 0, ...ear(i % 9000) }));
  assert.equal(P.readPlaces({ videos: [], songs: many }, () => null).songs.length, 1000);
});

test('a song is written so that it is read as the same song', () => {
  for (const entry of [ear(1, { artist: 'The Lanterns' }), { ...ear(2), source: 'qmusic', identifier: 'enjoymusic_song_two_aBcD0002' }, track(3)]) {
    const song = P.songOfEntry(entry);
    const written = P.entryOfSong({ ...song, size: 5, created: 9, genres: ['rock'], onNode: true });
    assert.deepEqual(P.songOfEntry(JSON.parse(JSON.stringify(written))), song);
    assert.ok(!('size' in written) && !('genres' in written) && !('onNode' in written));
  }
  // The cover of Ear-Bump and Q-Music follows from the song.
  assert.ok(!('cover' in P.entryOfSong(P.songOfEntry(ear(1)))));
});

test('videos that are left out here (hidden, deleted) take no song with them', () => {
  const { videos, songs: read } = P.readPlaces(body(), (v) => v);
  const kept = [1, 2];
  const left = P.mixed(kept.map((i) => videos[i]), P.placesAmong(read, kept));
  assert.deepEqual(left.map((x) => ('song' in x ? x.song.title : x.video.code)), ['Tune 1', 'Track 2', 'code2', 'code3', 'Tune 3']);
  assert.deepEqual(left.flatMap((x) => ('at' in x ? [x.at] : [])), [0, 1]);
});

// ---------------------------------------------------------------- older versions

test('older versions read the videos as before', () => {
  const doc = body();
  // The original app's check of a playlist (its isValidPlaylistMetadata): a title, and that every
  // entry of `videos` is a reference.
  const isRef = (r) => Boolean(r) && ['name', 'identifier', 'service'].every((k) => typeof r[k] === 'string' && r[k].trim());
  assert.ok(doc.title && Array.isArray(doc.videos) && doc.videos.every(isRef));
  assert.ok(doc.videos.every((v) => v.service === 'DOCUMENT'));
  assert.equal(parsePlaylistDocument(doc).videos.length, 3);
  // A playlist of songs only: an empty list, which is a playlist for them too.
  const { videos } = P.withPlaces({ title: 'x' }, [{ song: ear(1) }]);
  assert.deepEqual(videos, []);
});

test('the QDN description says how many songs there are, and older readers still find what they look for', () => {
  const doc = body({ genres: [302] });
  const d = V.playlistHeader({ ...doc, text: 'Mixed' });
  assert.equal(d, '**category:3;subcategory:;g:.302.;s:3;c:code1;c:code2;c:code3;**Mixed');
  assert.equal(P.headerSongs(d), 3);
  assert.equal(S.playlistHeaderCount(d), 3);
  assert.deepEqual(G.filedFromHeader(d), { category: 3, subcategory: null, genres: [302] });
  // (As the original app looks for a category, and for the code of a video.)
  assert.ok(d.includes('category:3;'));
  assert.equal(d.split(';').find((x) => x.startsWith('code:')), undefined);
  // Without songs the description is what it was.
  const plain = V.playlistHeader({ ...doc, songs: undefined, text: 'Mixed' });
  assert.equal(plain, '**category:3;subcategory:;g:.302.;c:code1;c:code2;c:code3;**Mixed');
  assert.equal(P.headerSongs(plain), 0);
  // Songs only: no videos, which is known.
  const only = V.playlistHeader({ ...doc, videos: [], text: 's:9;' });
  assert.equal(only, '**category:3;subcategory:;g:.302.;s:3;**s:9;');
  assert.equal(S.playlistHeaderCount(only), 0);
  assert.equal(P.headerSongs(only), 3);
  // Nothing of the text counts.
  assert.equal(P.headerSongs('**category:3;subcategory:;**s:9;'), 0);
  assert.equal(P.headerSongs('s:9;'), 0);
  assert.equal(P.headerSongs(null), 0);
});

test('a count says what it counts', () => {
  assert.equal(P.playlistCount(1), '1 video');
  assert.equal(P.playlistCount(10, 0, true), '10+ videos');
  assert.equal(P.playlistCount(0, 12), '12 songs');
  assert.equal(P.playlistCount(3, 12), '15 songs and videos');
  assert.equal(P.playlistCount(10, 12, true), '22+ songs and videos');
});

// ---------------------------------------------------------------- published again

test('Save to playlist: a video is added at the end and taken out, the songs stay', async () => {
  const v = { name: 'Clip Publisher', metadataId: clip(4).identifier };
  const added = decode(await D.withVideo(source(body()), v, true));
  assert.equal(short(added), 'v1 s1 s2 v2 v3 s3 v4');
  assert.deepEqual(added.songs, songs);
  assert.deepEqual(decode(await D.withVideo(source(added), v, false)), body());
  // The first video goes: what stood after it moves up with its place.
  const without = await D.withVideo(source(body()), { name: 'clip publisher', metadataId: clip(1).identifier }, false);
  assert.equal(short(decode(without)), 's1 s2 v2 v3 s3');
  assert.deepEqual(decode(without).songs.map((s) => s.at), [0, 0, 2]);
  assert.equal(P.headerSongs(without.description), 3);
  assert.equal(S.playlistHeaderCount(without.description), 2);
});

test('Save to playlist: a song, into a playlist of videos too', async () => {
  const plain = body();
  delete plain.songs;
  const song = P.songOfEntry(track(5));
  const r = await D.withSong(source(plain), song, true);
  assert.deepEqual(decode(r), { ...plain, songs: [{ at: 3, ...track(5) }] });
  assert.match(r.description, /;s:1;c:code1;/);
  assert.ok(D.listsSong(r.body, song));
  // Once: a second time changes nothing.
  assert.deepEqual(decode(await D.withSong(source(r.body), song, true)), r.body);
  assert.deepEqual(decode(await D.withSong(source(r.body), song, false)), plain);
  // A video after it, and another song: in the order they were added.
  const mixed = decode(await D.withVideo(source(r.body), { name: 'Clip Publisher', metadataId: clip(4).identifier }, true));
  assert.equal(short(decode(await D.withSong(source(mixed), P.songOfEntry(ear(6)), true))), 'v1 v2 v3 s5 v4 s6');
});

test('other genres leave songs, places and entries alone', async () => {
  const doc = body({ videos: [clip(1), null, 'x', clip(3)], songs: [{ at: 0, ...ear(1) }, { at: 3, ...ear(2) }] });
  const r = decode(await D.withGenres(source(doc), { category: 3, subcategory: null, genres: [302] }));
  assert.deepEqual(r.genres, [302]);
  assert.equal(short(r), 's1 v1 s2 v3');
});

/** The playlist as the editor saves it, with its list changed by `change`. */
const saved = async (doc, change, fields = {}) => {
  const src = source(doc);
  const loaded = D.fieldsOf(src);
  const entries = change(D.entriesOf(doc));
  const b = D.buildBody({ doc, loaded, fields: { ...loaded, ...fields }, entries: D.placedOf(entries, await D.resolveCodes(entries)) });
  return decode(await D.preparePublish({ name: 'Tester', identifier: src.identifier, title: 'Evenings', body: b, fallback: loaded }));
};

test('the editor: saved unchanged it is the same body', async () => {
  const doc = body({ songs: songs.map((s) => ({ ...s, later: 1 })) });
  assert.deepEqual(await saved(doc, (e) => e, { title: 'Other' }), { ...doc, title: 'Other' });
});

test('the editor: songs of a source that only a later version knows stay, and can be moved, named and taken out', async () => {
  const later = { source: 'newapp', service: 'AUDIO', name: 'New Publisher', identifier: 'newapp_song_1', title: 'Later tune', artist: 'Someone', cover: { service: 'IMAGE' }, more: { mood: 3 } };
  const doc = body({ songs: [songs[0], { at: 1, ...later }, songs[1], songs[2]] });
  assert.deepEqual(await saved(doc, (e) => e, { title: 'Other' }), { ...doc, title: 'Other' });
  // (Here it cannot be played: the page lists the others.)
  assert.equal(short(doc), 'v1 s1 s2 v2 v3 s3');
  const entries = D.entriesOf(doc);
  assert.deepEqual([entries[2].title, entries[2].name, entries[2].song.artist, entries[2].song.cover], ['Later tune', 'New Publisher', 'Someone', null]);
  const moved = await saved(doc, (e) => [...e.filter((x) => x.name !== 'New Publisher'), { ...e[2], rename: 'Much later' }]);
  assert.deepEqual(moved.songs.at(-1), { at: 3, ...later, title: 'Much later' });
  assert.deepEqual((await saved(doc, (e) => e.filter((_, i) => i !== 2))).songs, songs);
  // What names no song at all is left out, as with videos.
  assert.deepEqual((await saved(body({ songs: [...songs, { at: 1, source: 'newapp' }, { at: 1, source: 'newapp', name: ' ', identifier: 7 }] }), (e) => e)).songs, songs);
});

test('the editor: songs and videos change places, go, and get other titles', async () => {
  const doc = body();
  const swap = (a, b) => (e) => e.map((x, i) => (i === a ? e[b] : i === b ? e[a] : x));
  assert.equal(short(await saved(doc, swap(2, 3))), 'v1 s1 v2 s2 v3 s3');
  assert.equal(short(await saved(doc, (e) => e.filter((_, i) => i !== 0 && i !== 1))), 's2 v2 v3 s3');
  assert.equal(short(await saved(doc, (e) => [...e].reverse())), 's3 v3 v2 s2 s1 v1');
  assert.ok(!('songs' in (await saved(doc, (e) => e.filter((x) => !x.song)))));
  assert.deepEqual((await saved(doc, (e) => e.filter((x) => x.song))).videos, []);
  const named = await saved(doc, (e) => e.map((x) => (x.song?.track ? { ...x, rename: ' Live version ' } : x)));
  assert.equal(named.songs[1].title, 'Live version');
  assert.equal(named.songs[1].identifier, track(2).identifier);
  assert.ok(!('playlistTitle' in named.songs[1]));
});

test('the editor: the numbers of a list with `order` follow the videos alone', async () => {
  const doc = body({ videos: [clip(1, { order: 0 }), clip(2, { order: 1 }), clip(3, { order: 2 })] });
  const r = await saved(doc, (e) => [...e].reverse());
  assert.deepEqual(r.videos.map((v) => [v.code, v.order]), [['code3', 0], ['code2', 1], ['code1', 2]]);
  assert.ok(r.songs.every((s) => !('order' in s)));
});

test('a new playlist of what the player has: songs and music videos', async () => {
  const queue = [P.songOfEntry(ear(1)), songOfVideo({ name: 'Clip Publisher', metadataId: clip(1).identifier, title: 'A - B' }), P.songOfEntry(track(2))];
  const entries = queue.map(D.entryOfPlayed);
  const b = D.buildBody({
    doc: null, loaded: null,
    fields: { title: 'My queue', description: '', image: 'data:image/webp;base64,AAAA', category: 3 },
    entries: D.placedOf(entries, new Map([[entries[1].key, 'code1']])),
    commentsId: 'qtube_playlist__cm_x',
  });
  assert.deepEqual(Object.keys(b), ['title', 'version', 'description', 'htmlDescription', 'image', 'videos', 'songs', 'commentsId', 'category', 'subcategory']);
  assert.deepEqual(b.videos, [{ identifier: clip(1).identifier, service: 'DOCUMENT', name: 'Clip Publisher', code: 'code1' }]);
  assert.deepEqual(b.songs, [{ at: 0, ...ear(1) }, { at: 1, ...track(2) }]);
});

const file = (name) => new File([new Uint8Array(1000)], name, { type: 'video/mp4' });
const planFor = (doc) =>
  V.buildPlan({
    name: 'Clip Publisher',
    videos: [{ file: file('a.mp4'), title: 'Clip 4', description: '', cover: 'data:image/webp;base64,AAAA', extracts: [], duration: 10, keys: V.newVideoKeys('clip-4', () => 'Ab4', () => 'code4') }],
    category: 3, subcategory: null,
    playlist: { kind: 'existing', identifier: 'qtube_playlist_evenings_Ab12cd', doc },
    randomId: () => 'x', randomCode: () => 'y',
  });

test('a video published into a playlist goes after its last song', () => {
  const doc = body();
  const plan = planFor(doc);
  const r = V.playlistResource(plan, plan.videos);
  assert.equal(short(decode(r)), 'v1 s1 s2 v2 v3 s3 v4');
  assert.match(r.description, /;s:3;c:code1;c:code2;c:code3;c:code4;\*\*/);
  // Tried again, the list read just now has it already, in another place: it is added again, once.
  const again = P.withPlaces(doc, [{ video: { ...clip(4), identifier: plan.videos[0].metadataId } }, ...P.placesOf(doc)]);
  V.refreshPlaylist(plan, again);
  assert.equal(short(decode(V.playlistResource(plan, plan.videos))), 'v1 s1 s2 v2 v3 s3 v4');
  assert.deepEqual(decode(V.playlistResource(plan, plan.videos)).songs, songs);
  assert.deepEqual(decode(V.playlistResource(plan, [])), doc);
});

test('episodes and movies added to a series or collection leave songs in it where they are', async () => {
  const frames = { status: 'done', duration: 60, extracts: ['data:image/webp;base64,QUFB'], readable: true };
  for (const [kind, category] of [['series', 2], ['movie', 1]]) {
    const identifier = `qtube_playlist_${kind}_Aa11`;
    const doc = body({ category });
    const ref = { service: 'PLAYLIST', name: 'Tester', identifier };
    onNode.set(identifier, { doc, row: { ...ref, created: 1, size: 9000, metadata: { title: doc.title } } });
    const draft =
      kind === 'series'
        ? { kind, title: 'Evenings', description: '', coverImage: 'data:image/webp;base64,QUFB', addTo: { ref, title: 'Evenings' }, credits: [], episodes: [{ file: file('e1.mp4'), title: 'E1', season: 1, episode: 1, frames }] }
        : { kind, title: 'Ferry', description: '', file: file('ferry.mp4'), movieFrames: frames, collection: { ref, title: 'Evenings' }, credits: [] };
    const plan = await T.planTitlePublish(draft, { name: 'Tester', publicNode: false });
    sent.length = 0;
    const send = (batch, done) => V.publishResources(batch, (k, s) => s.processed && done?.(k));
    assert.equal((await T.runTitlePlan(plan, { name: 'Tester', publicKey: null, publicNode: false, send }, new Set())).ok, true);
    const now = decode(sent.flat().find((r) => r.service === 'PLAYLIST'));
    assert.deepEqual(now.songs, songs);
    assert.equal(now.videos.length, 4);
    assert.equal(short(now), 'v1 s1 s2 v2 v3 s3 v?');
  }
});

// ---------------------------------------------------------------- how much

test("the player's queue is saved once each, in its order", () => {
  const queue = [1, 2, 1, 3, 2, 4].map((n) => P.songOfEntry(ear(n)));
  const r = P.toSave(queue, 3);
  assert.deepEqual(r.songs.map((s) => s.title), ['Tune 1', 'Tune 2', 'Tune 3', 'Tune 4']);
  assert.equal(r.left, 0);
  assert.deepEqual(P.toSave([], 0), { songs: [], left: 0 });
});

test('of a long queue, what plays and what comes goes first', () => {
  const queue = Array.from({ length: 2000 }, (_, i) => P.songOfEntry(ear(i)));
  const titles = (r) => [r.songs[0].title, r.songs.at(-1).title, r.songs.length, r.left];
  assert.deepEqual(titles(P.toSave(queue, 0)), ['Tune 0', 'Tune 499', 500, 1500]);
  assert.deepEqual(titles(P.toSave(queue, 700)), ['Tune 700', 'Tune 1199', 500, 1500]);
  // Few come: those that played last fill it.
  assert.deepEqual(titles(P.toSave(queue, 1900)), ['Tune 1500', 'Tune 1999', 500, 1500]);
});

test('what comes is saved also when what plays was at the start already', () => {
  const queue = [0, ...Array.from({ length: 700 }, (_, i) => i + 1), 0, 900, 1, 901].map((n) => P.songOfEntry(ear(n)));
  const r = P.toSave(queue, 701);
  const titles = r.songs.map((s) => s.title);
  assert.deepEqual(titles.slice(-4), ['Tune 0', 'Tune 900', 'Tune 1', 'Tune 901']);
  // Before them what played last, and nothing twice.
  assert.equal(titles[0], 'Tune 205');
  assert.equal(new Set(titles).size, 500);
  assert.equal(r.left, 203);
});

test('the longest songs that can be saved still fit what a public node takes', async () => {
  const wide = (n) => '\u6b4c'.repeat(n);
  const queue = Array.from({ length: 1000 }, (_, i) =>
    P.songOfEntry({ ...track(i), name: wide(13), identifier: `t${i}`.padEnd(64, 'x'), title: wide(160), artist: wide(120), album: wide(160) })
  );
  const { songs: some, left } = P.toSave(queue, 0);
  assert.ok(some.length < 500 && some.length > 150, `${some.length}`);
  assert.equal(some.length + left, 1000);
  const entries = some.map(D.entryOfPlayed);
  const image = `data:image/webp;base64,${'A'.repeat(90_000)}`;
  const b = D.buildBody({ doc: null, loaded: null, fields: { title: 'Long', description: 'x'.repeat(5000), image, category: 3 }, entries: D.placedOf(entries, new Map()), commentsId: 'c' });
  const r = await D.preparePublish({ name: 'Tester', identifier: 'qtube_playlist_long_x', title: 'Long', body: b });
  assert.ok(r.data64.length < V.DOCUMENT_BUDGET, `${r.data64.length}`);
  // Everyday ones: five hundred of them.
  const usual = P.toSave(Array.from({ length: 1000 }, (_, i) => P.songOfEntry({ ...track(i), identifier: `track_file_${i}_aBcDeF` })), 0);
  assert.equal(usual.songs.length, 500);
});
