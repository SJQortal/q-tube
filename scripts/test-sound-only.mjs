// "Audio only" of a video (src/qt/lib/audio.ts): a song that was published as a video comes back as
// the kind of file it was, with its packets untouched and the video's title and channel in it. AAC
// comes as an .m4a, as from any other video. Where the index is does not matter.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-sound-only.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { soundOf } from '../src/qt/lib/audio.ts';
import { writeOgg } from '../src/qt/lib/song/ogg.ts';
import { partsOf, songMp4 } from '../src/qt/lib/song/mp4.ts';
import { readSongFile } from '../src/qt/lib/song/read.ts';
import { stillOf } from '../src/qt/lib/song/still.ts';
import { adts, be, box, bytes, file, flac, flacFrame, infoFrame, moov, mp3Frame, mp4aEntry, noise, opusHead, opusPacket, PICTURE, streamInfo } from './made-songs.mjs';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const tags = { title: 'Low\ntide', artist: 'Three Boats' };
/** A song as a video. `last`: with its index at the end, as cameras write it. */
async function video(song, last = false) {
  const { sound } = await readSongFile(song);
  const pieces = songMp4(sound, stillOf(PICTURE.setup, PICTURE.key), {});
  if (last) {
    // The places move by the size of the index.
    const [ftyp, moov, ...rest] = pieces;
    const b = moov.slice();
    const dv = new DataView(b.buffer);
    for (let i = 4; i < b.length - 8; i++)
      if (dv.getUint32(i) === 0x7374636f) for (let k = 0; k < dv.getUint32(i + 8); k++) dv.setUint32(i + 12 + 4 * k, dv.getUint32(i + 12 + 4 * k) - b.length);
    pieces.splice(0, pieces.length, ftyp, ...rest, b);
  }
  return new Blob(await partsOf(pieces, song, async (at, size) => new Uint8Array(await song.slice(at, at + size).arrayBuffer())));
}
const saved = async (v) => {
  const r = await soundOf(v.stream(), v.size, undefined, (at) => v.slice(at).arrayBuffer(), tags);
  return { ...r, blob: new Blob([r.bytes]), song: await readSongFile(new Blob([r.bytes])).catch((e) => e) };
};
async function packets(blob, { sizes, where }) {
  const all = Buffer.from(await new Blob(where.at.map((at, i) => blob.slice(at, at + where.size[i]))).arrayBuffer());
  let at = 0;
  return sizes.map((n) => all.subarray(at, (at += n)).toString('base64'));
}
const b64 = (list) => list.map((p) => Buffer.from(p).toString('base64'));

const SONGS = {
  mp3: () => [range(200, (i) => mp3Frame([128, 192][i % 2], i)), (p) => file(infoFrame(200, 576, 1300), ...p), 'audio/mpeg'],
  flac: () => [range(120, (i) => flacFrame(i, 0, 100 * (i % 5))), (p) => file(...flac(p, 120 * 4096)), 'audio/flac'],
  opus: () => [range(300, (i) => opusPacket(50 + i, i)), (p) => new Blob(writeOgg(opusHead, p, 300 * 960 - 312 - 700, [])), 'audio/ogg'],
};
for (const [ext, song] of Object.entries(SONGS))
  test(`a song that was ${ext} comes back as one`, async () => {
    const [list, make, type] = song();
    const from = make(list);
    const before = await readSongFile(from);
    for (const last of [false, true]) {
      const got = await saved(await video(from, last));
      assert.deepEqual([got.ext, got.type], [ext, type]);
      assert.deepEqual(await packets(got.blob, got.song.sound), b64(list));
      // The silence that an MP3's encoder put before the song is part of the video's sound.
      const more = ext === 'mp3' ? before.sound.skip : 0;
      assert.deepEqual([got.song.sound.skip, got.song.sound.length], [before.sound.skip - more, ext === 'mp3' ? 200 * 1152 : before.sound.length]);
      assert.deepEqual([got.song.tags.title, got.song.tags.artist], ['Low tide', 'Three Boats']);
      if (ext === 'flac') assert.deepEqual([...got.bytes.subarray(8, 42)], [...streamInfo(120 * 4096)]);
    }
  });

test('an MP3 that never said how much silence there is does not say so now', async () => {
  const list = range(50, (i) => mp3Frame(128, i, i % 2));
  const got = await saved(await video(file(...list)));
  assert.deepEqual([got.song.sound.skip, got.song.sound.length], [0, 50 * 1152]);
  assert.deepEqual(await packets(got.blob, got.song.sound), b64(list));
  // It says how many frames there are, so that players know its length.
  const at = Buffer.from(got.bytes).indexOf('Info');
  assert.deepEqual([...got.bytes.subarray(at + 8, at + 12)], be(50, 4));
});

test('AAC stays an .m4a', async () => {
  const got = await saved(await video(file(...range(100, (i) => adts(200 + i, i)))));
  assert.deepEqual([got.ext, got.type], ['m4a', 'audio/mp4']);
  assert.equal(got.song.sound.sizes.length, 100);
  assert.deepEqual([got.song.tags.title, got.song.tags.artist], ['Low tide', 'Three Boats']);
});

/** A video as another program made it, with sound of the kind `entry`. */
function other(entry, list = range(100, (i) => noise(200, i)), more = {}) {
  const ftyp = box('ftyp', 'isom', be(0, 4), 'isom');
  const index = (at) => moov({ sizes: list.map((p) => p.length), at: [at], each: list.length, entry, ...more });
  const size = index(0).length;
  return new Blob([ftyp, index(ftyp.length + size + 8), box('mdat', ...list)]);
}

test('sound of other kinds is refused, or kept in an .m4a, as before', async () => {
  const ac3 = box('ac-3', mp4aEntry().subarray(8, 36), box('dac3', 0x50, 0x11, 0x40));
  await assert.rejects(saved(other(ac3)), /ac-3/);
  // MPEG sound of layer II says it is of the kind that MP3 is.
  const two = range(60, (i) => bytes(0xff, 0xfd, 0x84, 0x00, noise(380, i)));
  const got = await saved(other(mp4aEntry('mp4a', 0x6b), two));
  assert.equal(got.ext, 'm4a');
  assert.ok(Buffer.from(got.bytes).includes(Buffer.from(two[59])));
  const three = await saved(other(mp4aEntry('mp4a', 0x6b), range(60, (i) => mp3Frame(128, i))));
  assert.equal(three.ext, 'mp3');
});

test('a video made for streaming says that its sound goes on to the end, not how long it is', async () => {
  const mp3 = await saved(other(mp4aEntry('mp4a', 0x6b), range(60, (i) => mp3Frame(128, i)), { ticks: 1152, elst: [[0, 1105]] }));
  assert.deepEqual([mp3.ext, mp3.song.sound.skip, mp3.song.sound.length], ['mp3', 1105, 60 * 1152 - 1105]);

  const dOps = box('dOps', 0, 2, be(312, 2), be(48000, 4), be(0, 2), 0);
  const opus = await saved(other(box('Opus', mp4aEntry().subarray(8, 36), dOps), range(100, (i) => opusPacket(200, i)), { ticks: 960, rate: 48000, elst: [[0, 312]] }));
  assert.equal(opus.ext, 'opus');
  // The last page of an Ogg file says how many samples there are up to its end.
  const b = Buffer.from(opus.bytes);
  assert.equal(Number(b.readBigInt64LE(b.lastIndexOf('OggS') + 6)), 100 * 960);
});
