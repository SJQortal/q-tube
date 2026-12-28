// Checks songs in the publish window: the title from the file's tags, what its picture says, the list
// of picked files with songs in it (their covers, "Use for all"), what a movie or a series does with
// them, when its video is made anew, and that what is published is an ordinary video. Making the
// video itself is not checked here: songVideo.ts and media.ts are stand-ins.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-publish-songs.mjs   (Node 22.6 or newer)
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const standIn = {
  './songVideo': `
    export const SONG_ACCEPT = 'audio/*,.mp3';
    export const isSongFile = (f) => f.type.startsWith('audio/') || (!f.type && /\\.(mp3|m4a|ogg)$/i.test(f.name));
    export const canMakeSongVideo = async () => true;
    export const readSong = async () => { throw new Error('not here'); };
    export const songPicture = async (cover, words) => ({ width: 1280, height: 720, cover, words });
    export const makeSongVideo = (...a) => globalThis.makeSongVideo(...a);`,
  './media': `
    export const bestFrame = (frames) => frames[0];
    export const openVideo = async () => ({ duration: globalThis.playable ?? 61.5, close() {} });
    export const stillPictures = (p) => ({ cover: 'picture of ' + JSON.stringify([p.cover, p.words]), extract: 'small' });`,
};
// The app's modules import without extensions and use TypeScript that type stripping does not
// take: they are compiled with the project's TypeScript as they load.
const hooks = `
import { readFile } from 'node:fs/promises';
let ts, standIn;
export async function initialize(data) { standIn = data.standIn; ts = (await import(data.typescript)).default; }
export async function resolve(specifier, context, next) {
  if (standIn[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(standIn[specifier]), shortCircuit: true };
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
  data: { typescript: pathToFileURL(root + 'node_modules/typescript/lib/typescript.js').href, standIn },
});

const stored = new Map();
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout };
globalThis.document = { documentElement: { dataset: {} } };
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, String(v)), removeItem: (k) => stored.delete(k) };
globalThis.DOMParser = class {
  parseFromString(html) {
    return { body: { textContent: html.replace(/<[^>]*>/g, ' ') } };
  }
};

const { titleFromTags, songWords } = await import('../src/qt/components/publish/songTitle.ts');
const { carriedVideos, isReadSong, isSong, itemsOf, itemsReducer, needsPicture, newItem, videoFiles } = await import('../src/qt/components/publish/items.ts');
const { changeKind } = await import('../src/qt/components/publish/kindChange.ts');
const { songVideo } = await import('../src/qt/components/publish/songMaker.ts');
const { buildPlan, MAX_VIDEO_BYTES } = await import('../src/qt/lib/publishVideo.ts');

const mp3 = (name = '01 slow_river.mp3') => new File(['sound'], name, { type: 'audio/mpeg' });
const mp4 = (name = 'harbour.mp4') => new File(['film'], name, { type: 'video/mp4' });
const tags = { duration: 61.4, copied: true, title: 'Slow River', artist: 'Harbor Lane', album: null, cover: null };
/** The list after these actions. */
const list = (files, ...actions) => {
  let items = itemsReducer([], { type: 'add', items: files.map(newItem) });
  for (const a of actions) items = itemsReducer(items, a(items));
  return items;
};
const read = (n, song = tags, cover = null) => (items) => ({ type: 'song', key: items[n].key, song, cover });

test('the title is "Artist - Title" from the tags', () => {
  assert.equal(titleFromTags({ title: 'Slow River', artist: 'Harbor Lane' }), 'Harbor Lane - Slow River');
  assert.equal(titleFromTags({ title: ' Slow \n River ', artist: null }), 'Slow River');
  assert.equal(titleFromTags({ title: null, artist: 'Harbor Lane' }), null, 'no title: the file name says more');
  assert.equal(titleFromTags({ title: 'Harbor Lane - Slow River', artist: 'Harbor Lane' }), 'Harbor Lane - Slow River', 'not twice');
  assert.equal(titleFromTags({ title: 'Slow River', artist: 'Unknown Artist' }), 'Slow River', 'no artist');
  assert.equal(titleFromTags({ title: 'Blue Kettle - Remix', artist: 'Harbor Lane' }), 'Harbor Lane - Blue Kettle - Remix');
});

test('the card without a cover says title and artist, as Music reads them', () => {
  assert.deepEqual(songWords('Harbor Lane - Slow River'), { title: 'Slow River', artist: 'Harbor Lane' });
  assert.deepEqual(songWords('Slow River'), { title: 'Slow River', artist: '' });
  assert.deepEqual(songWords(''), { title: '', artist: '' });
  for (const [title, artist] of [['Slow River', 'Harbor Lane'], ['Kettle (Live)', 'The Blue Kettle']])
    assert.deepEqual(songWords(titleFromTags({ title, artist })), { title, artist }, 'and back');
});

test('songs are picked like videos', () => {
  const { videos, skipped } = videoFiles([mp3(), mp4(), new File(['x'], 'notes.txt', { type: 'text/plain' }), new File(['x'], 'tone.m4a')]);
  assert.deepEqual(videos.map((f) => f.name), ['01 slow_river.mp3', 'harbour.mp4', 'tone.m4a']);
  assert.equal(skipped, 1);
});

test('a song that was read: its title, its cover, and never "choose a thumbnail"', () => {
  let [it] = list([mp3()]);
  assert.equal(it.title, '01 slow river');
  assert.ok(isSong(it) && !isReadSong(it));
  [it] = list([mp3()], read(0, tags, 'own'));
  assert.ok(isReadSong(it));
  assert.equal(it.phase, 'ready');
  assert.equal(it.title, 'Harbor Lane - Slow River');
  assert.equal(it.cover, 'own');
  assert.equal(it.duration, 61.4);
  assert.deepEqual(it.frames, []);
  [it] = list([mp3()], read(0));
  assert.equal(it.cover, null);
  assert.equal(needsPicture(it), false, 'a card is drawn');
  [it] = list([mp3()], read(0, { ...tags, title: null }));
  assert.equal(it.title, '01 slow river', 'the file name');
  [it] = list([mp3()], read(0, { ...tags, title: 'x'.repeat(400) }));
  assert.ok(it.title.length <= 180, 'as long as a title may be');
});

test('what was typed or chosen while it was read stays', () => {
  const [it] = list(
    [mp3()],
    (i) => ({ type: 'update', key: i[0].key, patch: { title: 'My own words' } }),
    (i) => ({ type: 'coverAll', custom: { cover: 'mine', extract: null } }),
    read(0, tags, 'own')
  );
  assert.equal(it.title, 'My own words');
  assert.equal(it.cover, 'mine');
  assert.equal(it.ownCover, 'own', 'and the one in the file can still be chosen');
});

test('songs of an album that were picked at once stand in its order', () => {
  const song = (n, track, album = 'Night Boats') => read(n, { ...tags, title: `Song ${track}`, album, track });
  /** Each is read where it stands by then, as they were picked. */
  const inTurn = (files, songs) => {
    let items = itemsReducer([], { type: 'add', items: files.map(newItem) });
    const keys = items.map((i) => i.key);
    songs.forEach((s, n) => s && (items = itemsReducer(items, { ...s(items), key: keys[n] })));
    return items;
  };
  const names = (items) => items.map((i) => i.title.split(' ').at(-1));
  // (Windows hands over the last one that was clicked first; the second disc comes behind the first.)
  assert.deepEqual(names(inTurn([mp3(), mp3(), mp3(), mp3()], [song(0, 2001), song(0, 1001), song(0, 1003), song(0, 1002)])), ['1001', '1002', '1003', '2001']);
  assert.deepEqual(names(inTurn([mp3(), mp4(), mp3(), mp3('b.mp3'), mp3()], [song(0, 1002), null, song(0, 1001), song(0, null), song(0, 1001, 'Another')])), ['1001', 'harbour', '1002', 'null', '1001'], 'the others stay where they are');
  let items = inTurn([mp3()], [song(0, 1002)]);
  items = itemsReducer(items, { type: 'add', items: [newItem(mp3())] });
  assert.deepEqual(names(itemsReducer(items, song(1, 1001)(items))), ['1002', '1001'], 'picked one after the other: as they were picked');
});

test('one cover for all: songs and videos', () => {
  const items = list([mp3(), mp3('02 copper.mp3'), mp4()], read(0, tags, 'own'), read(1), (i) => ({ type: 'ready', key: i[2].key, duration: 12, frames: [], cover: null, warning: null }), () => ({
    type: 'coverAll',
    custom: { cover: 'own', extract: null },
  }));
  assert.deepEqual(items.map((i) => i.cover), ['own', 'own', 'own']);
  assert.deepEqual(items.map((i) => i.custom?.cover ?? null), [null, 'own', 'own'], 'the first has it already');
});

test('songs are no movie and no episodes, and are back in Music', () => {
  const items = list([mp3(), mp4(), mp3('02 copper.mp3')], read(0, tags, 'own'));
  const left = (kind, form, more = {}) => ({ kind, name: 'Me', openGenres: false, form, ...more });
  // (Left before the episodes were read from the file names.)
  const title = (kind, forms) => left(kind, { draft: forms[kind].draft, answered: true }, { waiting: kind === 'series' });
  const videos = carriedVideos(items);
  assert.deepEqual(videos.map((v) => Boolean(v.song)), [true, false, true]);
  const movie = changeKind(null, left('music', { items, filings: {} }, { videos }), 'movie');
  assert.deepEqual(movie.videos.map((v) => v.file.name), ['harbour.mp4']);
  assert.deepEqual(movie.songs.map((v) => v.file.name), ['01 slow_river.mp3', '02 copper.mp3']);
  const series = changeKind(movie, title('movie', movie), 'series');
  assert.equal(series.videos.length, 1);
  assert.equal(series.songs.length, 2, 'they wait there too');
  const back = changeKind(series, title('series', series), 'music');
  assert.deepEqual(back.videos.map((v) => v.file.name), ['01 slow_river.mp3', 'harbour.mp4', '02 copper.mp3'], 'in the order they were picked');
  assert.equal(back.songs, undefined);
});

test('songs that waited while a movie was published are still there', () => {
  const items = list([mp3(), mp4()], read(0, tags, 'own'), (i) => ({ type: 'update', key: i[0].key, patch: { title: 'My own words', description: 'And more' } }));
  const form = { items, filings: { music: { category: 3, genres: [301] } }, playlist: 'mine', owner: 'Me', plTitle: '', plDesc: '' };
  const movie = changeKind(null, { kind: 'music', name: 'Me', openGenres: false, videos: carriedVideos(items), form }, 'movie');
  const published = (name, more) => ({ kind: null, name, openGenres: false, ...more });
  const music = changeKind(movie, published('Me', { songs: true }), 'music');
  assert.deepEqual(itemsOf(music), [items[0]], 'the song as it was, and not the movie');
  assert.deepEqual(music.video.filings, form.filings);
  assert.equal(music.video.playlist, 'mine');
  assert.equal(changeKind(movie, published('Another', { songs: true }), 'music').video.playlist, 'none', 'a playlist belongs to one name');
  const series = changeKind(movie, published('Me', { songs: true }), 'series');
  assert.deepEqual([series.videos.length, series.songs.length, series.movie], [0, 1, undefined], 'or they wait on');
  assert.deepEqual(changeKind(movie, published('Me'), 'music').videos, [], 'given up: nothing goes along');
});

test('the video of a song is made once, and anew for another picture or title', async () => {
  let made = 0;
  globalThis.makeSongVideo = async (file) => (made++, new File(['a video ' + made], file.name.replace('.mp3', '.mp4'), { type: 'video/mp4' }));
  const o = () => ({ signal: new AbortController().signal, onProgress() {} });
  const [it] = list([mp3()], read(0));
  const first = await songVideo(it, o());
  assert.equal(first.file.name, '01 slow_river.mp4');
  assert.equal(first.duration, 61.5, 'its own length');
  assert.equal(first.cover, 'picture of [null,{"title":"Slow River","artist":"Harbor Lane"}]');
  assert.deepEqual(first.extracts, ['small'], 'one hover picture: older versions show "deleted" without any');
  assert.equal((await songVideo({ ...it, description: 'Words' }, o())).file, first.file);
  assert.equal(made, 1);
  assert.notEqual((await songVideo({ ...it, title: 'Harbor Lane - Slower River' }, o())).file, first.file, 'the title is in the picture');
  const covered = await songVideo({ ...it, cover: 'mine' }, o());
  assert.equal(made, 3);
  assert.equal((await songVideo({ ...it, cover: 'mine', description: 'Words' }, o())).file, covered.file);
  assert.equal(made, 3);
  assert.notEqual((await songVideo({ ...it, cover: 'mine', title: 'Another title' }, o())).file, covered.file, 'under a cover it is not, but the file says it');
});

test('the video says of itself what its title says, not what was taken out of that', async () => {
  let says;
  globalThis.makeSongVideo = async (file, { title, artist, album }) => ((says = [title, artist, album]), new File(['a video'], 'a.mp4', { type: 'video/mp4' }));
  const memo = { ...tags, title: '12 Example Street', artist: 'Jo Example', album: 'Voice Memos' };
  const [it] = list([mp3()], read(0, memo));
  assert.equal(it.title, 'Jo Example - 12 Example Street');
  const o = { signal: new AbortController().signal, onProgress() {} };
  await songVideo(it, o);
  assert.deepEqual(says, ['12 Example Street', 'Jo Example', null]);
  await songVideo({ ...it, title: 'Rain on a roof' }, o);
  assert.deepEqual(says, ['Rain on a roof', '', null]);
});

test('a video that failed, was stopped or is too large is not kept', async () => {
  const o = { signal: new AbortController().signal, onProgress() {} };
  const [it] = list([mp3()], read(0));
  globalThis.makeSongVideo = async () => {
    throw new Error('No sound in it');
  };
  await assert.rejects(songVideo(it, o), /No sound in it/);
  globalThis.makeSongVideo = async () => ({ size: MAX_VIDEO_BYTES + 1 });
  await assert.rejects(songVideo(it, o), /larger than 2 GB/);
  globalThis.makeSongVideo = async () => new File(['fine'], 'fine.mp4', { type: 'video/mp4' });
  assert.equal((await songVideo(it, o)).file.name, 'fine.mp4', 'the next try makes it');
});

test('what is published is an ordinary video under Music', async () => {
  globalThis.makeSongVideo = async () => new File(['a video of it'], '01 slow_river.mp4', { type: 'video/mp4' });
  const [it] = list([mp3()], read(0));
  const made = await songVideo(it, { signal: new AbortController().signal, onProgress() {} });
  const plan = buildPlan({ name: 'Northfield Films', videos: [{ title: it.title, description: '', link: null, ...made }], category: 3, subcategory: null, playlist: { kind: 'none' } });
  const { video: file, metadata: doc } = plan.videos[0];
  assert.equal(file.file, made.file);
  assert.equal(file.service, 'VIDEO');
  assert.equal(file.filename, '01 slow_river.mp4');
  assert.equal(doc.title, 'Harbor Lane - Slow River');
  assert.equal(doc.category, 3);
  assert.equal(doc.videoType, 'video/mp4');
  assert.equal(doc.filename, 'Harbor Lane - Slow River.mp4');
  assert.equal(doc.fileSize, made.file.size);
  assert.equal(doc.duration, 61.5);
  assert.deepEqual(doc.extracts, ['small']);
  assert.ok(!('hoverClip' in doc) && !('look' in doc));
});

test('a song carried to another kind of video comes back whole', () => {
  const items = list([mp3()], read(0, tags, 'own'));
  const [again] = itemsOf({ videos: carriedVideos(items), video: { items } });
  assert.equal(again.song, tags);
  assert.equal(again.cover, 'own');
});
