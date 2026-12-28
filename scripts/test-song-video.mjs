// A song and one picture as an MP4 (src/qt/lib/song): the frames after the picture, the index that
// says where each second of picture and sound lies, sound that is brought to another speed, and the
// words on a picture that is drawn. With ffmpeg on this device, all of it is decoded too.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-song-video.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { boxAt, boxesIn } from '../src/qt/lib/mp4Boxes.ts';
import { Source } from '../src/qt/lib/song/bytes.ts';
import { KEY_EVERY, partsOf, songMp4, TURN } from '../src/qt/lib/song/mp4.ts';
import { readSongFile } from '../src/qt/lib/song/read.ts';
import { Resampler, toStereo } from '../src/qt/lib/song/samples.ts';
import { packetsOf } from '../src/qt/lib/song/sound.ts';
import { stillOf, toI420 } from '../src/qt/lib/song/still.ts';
import { isRtl, linesOf } from '../src/qt/lib/song/words.ts';
import { adts, be, file, infoFrame, mp3Frame, noise, PICTURE } from './made-songs.mjs';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const num = (b, at, size = 4) => [...b.subarray(at, at + size)].reduce((n, x) => n * 256 + x, 0);
/** The whole new file. */
async function made(blob, tags = {}) {
  const { sound } = await readSongFile(blob);
  const pieces = songMp4(sound, stillOf(PICTURE.setup, PICTURE.key), tags);
  const src = new Source(blob);
  const parts = await partsOf(pieces, blob, async (at, size) => (await src.at(at, size)).slice(0, size));
  return { sound, bytes: new Uint8Array(await new Blob(parts).arrayBuffer()) };
}
/** The tables of a track, as numbers. */
function track(moov, no) {
  const trak = [...boxesIn(moov)].filter(([t]) => t === 'trak')[no][1];
  const stbl = boxAt(trak, 'mdia', 'minf', 'stbl');
  const list = (name, each = 1) => {
    const b = boxAt(stbl, name);
    return b && range(num(b, 4), (i) => range(each, (k) => num(b, 8 + 4 * (each * i + k))));
  };
  const stsz = boxAt(stbl, 'stsz');
  const groups = list('stsc', 3);
  const places = list('stco').flat();
  const sizes = range(num(stsz, 8), (i) => num(stsz, 12 + 4 * i));
  let k = 0;
  const packets = places.flatMap((at, g) => {
    const count = groups.findLast(([from]) => from <= g + 1)[1];
    return range(count, () => ({ at: (at += sizes[k]) - sizes[k], size: sizes[k++] }));
  });
  return { trak, packets, places, groups, ticks: list('stts', 2).flatMap(([n, t]) => new Array(n).fill(t)), keys: list('stss')?.flat(), stbl };
}
const sum = (l) => l.reduce((a, b) => a + b, 0);

test('the index points at every frame and packet, two seconds of each by turns', async () => {
  const frames = range(2800, (i) => mp3Frame(192, i, i % 2));
  const { sound, bytes } = await made(file(infoFrame(2800, 576, 900), ...frames), { title: 'Harbour', artist: 'Three Boats' });
  assert.deepEqual([...boxesIn(bytes)].map(([t]) => t), ['ftyp', 'moov', 'mdat']);
  const moov = boxAt(bytes, 'moov');
  const [video, audio] = [track(moov, 0), track(moov, 1)];

  assert.equal(audio.packets.length, frames.length);
  audio.packets.forEach((p, i) => assert.ok(Buffer.from(bytes.subarray(p.at, p.at + p.size)).equals(Buffer.from(frames[i])), `packet ${i}`));
  const seconds = Math.ceil((sound.skip + sound.length) / 44100);
  assert.equal(video.packets.length, seconds);
  assert.deepEqual(video.keys, range(Math.ceil(seconds / KEY_EVERY), (i) => i * KEY_EVERY + 1));
  // Every stretch between two whole pictures is the same.
  video.packets.forEach((p, i) => assert.ok(Buffer.from(bytes.subarray(p.at, p.at + p.size)).equals(Buffer.from(bytes.subarray(video.packets[i % KEY_EVERY].at).subarray(0, p.size))), `frame ${i}`));

  // The picture lasts as long as the sound, to the tick: with the encoder's silence, not without.
  const length = 576 + 529 + sound.length;
  assert.equal(sum(video.ticks), length);
  assert.equal(num(boxAt(moov, 'mvhd'), 16), length);
  const elst = boxAt(audio.trak, 'edts', 'elst');
  assert.deepEqual([num(elst, 4), num(elst, 8), num(elst, 12)], [1, length, 0]);
  assert.equal(boxAt(video.trak, 'edts'), null);

  // By turns: the sound of two seconds right behind their picture.
  let time = 0;
  let k = 0;
  audio.places.forEach((at, g) => {
    const last = video.packets[Math.min(TURN * (g + 1), seconds) - 1];
    assert.equal(video.places[g], video.packets[TURN * g].at);
    assert.equal(at, last.at + last.size, `turn ${g}`);
    while (audio.packets[k] && (g + 1 === audio.places.length || audio.packets[k].at < audio.places[g + 1])) time += audio.ticks[k++];
    assert.ok(g === audio.places.length - 1 || (time >= (g + 1) * TURN * 44100 && time < (g + 1) * TURN * 44100 + 1152), `turn ${g} ends at ${time}`);
  });
});

test('a whole picture comes more often where a second of sound is big', async () => {
  const { sound } = await readSongFile(file(...range(2800, (i) => mp3Frame(192, i))));
  const still = stillOf(PICTURE.setup, PICTURE.key);
  for (const [times, every] of [[1, KEY_EVERY], [5, 8], [40, TURN]]) {
    const big = { ...sound, sizes: sound.sizes.map((n) => n * times), where: { at: [0], size: [sum(sound.sizes) * times] } };
    const { keys } = track(boxAt(songMp4(big, still, {})[1], 'moov'), 0);
    assert.deepEqual(keys, range(keys.length, (i) => i * every + 1), `${times} times`);
    assert.ok(keys.length > 2);
  }
});

test('only a beginning that was cut away is left out, not the silence of an encoder', async () => {
  const frames = file(...range(300, (i) => mp3Frame(128, i)));
  const { sound } = await readSongFile(frames);
  const still = stillOf(PICTURE.setup, PICTURE.key);
  for (const [skip, from] of [[0, null], [312, 0], [1024, 0], [2112, 0], [8000, 0], [44100, 38 * 1152]]) {
    const moov = boxAt(songMp4({ ...sound, skip, length: sound.length - skip - 100 }, still, {})[1], 'moov');
    const elst = boxAt(track(moov, 1).trak, 'edts', 'elst');
    assert.deepEqual([num(elst, 8), num(elst, 12)], [sound.length - 100 - (from ?? 0), from ?? 0], String(skip));
    assert.equal(sum(track(moov, 0).ticks), num(elst, 8));
  }
});

test('a song of hours stays in its file, and one in crumbs is copied', async () => {
  const long = file(...range(3000, (i) => mp3Frame(128, i)));
  const { sound } = await readSongFile(long);
  const pieces = songMp4(sound, stillOf(PICTURE.setup, PICTURE.key), {});
  const steps = [];
  await partsOf(pieces, long, () => assert.fail('it was read'), (done) => steps.push(done));
  assert.ok(steps.length && steps.every((x, i) => x < 1 && x > (steps[i - 1] ?? 0)));
  await assert.rejects(partsOf(pieces, long, null, () => { throw new Error('stop'); }), /stop/);
  const crumbs = await made(file(...range(900, (i) => adts(300, i))));
  const packets = track(boxAt(crumbs.bytes, 'moov'), 1).packets;
  packets.forEach((p, i) => assert.deepEqual(crumbs.bytes.subarray(p.at, p.at + p.size), noise(300, i)));
});

test('a song shorter than a second, and one of a second and a bit', async () => {
  for (const [n, frames] of [[10, 1], [39, 2]]) {
    const { sound, bytes } = await made(file(...range(n, (i) => mp3Frame(128, i))));
    const video = track(boxAt(bytes, 'moov'), 0);
    assert.equal(video.packets.length, frames);
    assert.equal(sum(video.ticks), sound.length);
  }
});

test('only pictures that can be gone on with are taken', () => {
  const still = stillOf(PICTURE.setup, PICTURE.key);
  // Four parts, as the encoder made them, and frames of a few bytes that count on.
  assert.equal(still.key.length, PICTURE.key.length);
  const same = range(40, (i) => still.same(i + 1));
  assert.ok(same.every((b) => b.length < 20 && b[4] === 0x41));
  assert.equal(new Set(same.slice(0, 16).map(String)).size, 16);
  const high = PICTURE.setup.slice();
  high[9] = 100;
  assert.equal(stillOf(high, PICTURE.key), null);
  assert.equal(stillOf(PICTURE.setup, new Uint8Array()), null);
});

test('colours as HD video has them', () => {
  const dots = (r, g, b) => new Uint8ClampedArray(range(16, () => [r, g, b, 255]).flat());
  for (const [rgb, yuv] of [[[0, 0, 0], [16, 128, 128]], [[255, 255, 255], [235, 128, 128]], [[255, 0, 0], [63, 102, 240]], [[0, 0, 255], [32, 240, 118]], [[0, 255, 0], [173, 42, 26]]]) {
    const o = toI420(dots(...rgb), 4, 4);
    assert.equal(o.length, 24);
    assert.deepEqual([o[0], o[16], o[20]], yuv, String(rgb));
  }
});

// ---------------------------------------------------------------- the speed of the sound

test('a tone stays the tone at another speed, in whatever pieces it comes', () => {
  for (const rate of [8000, 11025, 22050, 44100, 88200, 96000, 192000]) {
    const n = Math.round(rate * 0.7);
    const at = (r) => (i) => Math.sin((2 * Math.PI * 997 * i) / r);
    const from = Float32Array.from({ length: n }, (_, i) => at(rate)(i));
    const r = new Resampler(rate);
    const out = [];
    for (let i = 0, k = 1; i < n; i += k, k = (k * 7 + 3) % 5000) out.push(...r.push(from.subarray(i, i + k)));
    out.push(...r.end());
    assert.equal(out.length, Math.ceil((n * 48000) / rate), `${rate}`);
    let [signal, wrong] = [0, 0];
    for (let i = 2000; i < out.length - 2000; i++) {
      const want = at(48000)(i);
      signal += want * want;
      wrong += (out[i] - want) ** 2;
    }
    assert.ok(10 * Math.log10(signal / wrong) > 85, `${rate}: ${(10 * Math.log10(signal / wrong)).toFixed(1)} dB`);
  }
});

test('what the slower speed cannot hold is gone, not heard as another tone', () => {
  const r = new Resampler(96000);
  const out = r.push(Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 30000 * i) / 96000)));
  assert.ok(out.slice(500).every((x) => Math.abs(x) < 0.001));
});

test('more channels than two become two, never louder than one can be', () => {
  const six = [1, 1, 1, 1, 1, 1].map((v) => new Float32Array([v, 0]));
  const two = toStereo(six);
  assert.equal(two.length, 2);
  assert.ok(two.every((p) => Math.abs(p[0] - 1) < 1e-6 && p[1] === 0));
  const left = toStereo(six.map((_, i) => new Float32Array([i === 0 ? 1 : 0])));
  assert.ok(left[0][0] > 0.3 && left[1][0] === 0);
  const bass = toStereo(six.map((_, i) => new Float32Array([i === 3 ? 1 : 0])));
  assert.deepEqual([bass[0][0], bass[1][0]], [0, 0]);
  const one = [new Float32Array([0.5])];
  assert.equal(toStereo(one), one);
});

test('packets are put together again, also over the end of a stretch', async () => {
  const blob = new Blob([noise(1000)]);
  const got = [];
  for await (const p of packetsOf(new Source(blob), { sizes: [10, 30, 5], where: { at: [100, 500], size: [25, 20] } })) got.push(...p);
  assert.deepEqual(got, [...noise(1000).subarray(100, 125), ...noise(1000).subarray(500, 520)]);
});

// ---------------------------------------------------------------- the words on the picture

test('lines end where a word does, and say when there is more', () => {
  const measure = (s) => [...s].length;
  assert.deepEqual(linesOf('The lights over the harbour', 11, 4, measure), ['The lights', 'over the', 'harbour']);
  assert.deepEqual(linesOf('The lights over the harbour', 11, 2, measure), ['The lights', 'over the h…']);
  assert.deepEqual(linesOf('Short', 11, 2, measure), ['Short']);
  assert.deepEqual(linesOf('Donaudampfschifffahrt ahoi', 10, 3, measure), ['Donaudampf', 'schifffahr', 't ahoi']);
  assert.deepEqual(linesOf('Donaudampfschifffahrt ahoi', 10, 1, measure), ['Donaudamp…']);
  assert.deepEqual(linesOf('   ', 10, 2, measure), []);
  for (const text of ['夜の海辺で聞いた古い歌と波の音', 'أغنية قديمة سمعتها على شاطئ البحر في الليل', '👩‍👩‍👧‍👦'.repeat(9), 'a'.repeat(200)])
    for (const width of [5, 12]) {
      const lines = linesOf(text, width, 3, measure);
      assert.ok(lines.length <= 3 && lines.every((l) => measure(l) <= width || width === 5), text);
      assert.ok(!lines.join('').includes('\uFFFD'));
    }
});

test('which way a title is read', () => {
  assert.ok(isRtl('"أغنية" by Ada'));
  assert.ok(isRtl('2 שירים'));
  assert.ok(!isRtl('Ada - أغنية'));
  assert.ok(!isRtl('123'));
});

// ---------------------------------------------------------------- with ffmpeg

const has = (...args) => spawnSync('ffmpeg', args).status === 0;
const skip = !has('-version') || !has('-v', 'error', '-f', 'lavfi', '-i', 'sine=d=0.1', '-c:a', 'libmp3lame', '-f', 'null', '-');
const dir = skip ? null : mkdtempSync(join(tmpdir(), 'songs-'));
after(() => dir && rmSync(dir, { recursive: true, force: true }));
const ffmpeg = (...args) => {
  const r = spawnSync('ffmpeg', ['-v', 'warning', '-nostdin', '-y', ...args], { maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, String(r.stderr));
  return { out: r.stdout, said: String(r.stderr).trim() };
};
const heard = (f) => new Float32Array(Uint8Array.from(ffmpeg('-i', f, '-map', '0:a', '-f', 'f32le', '-').out).buffer);

for (const [name, ...how] of [
  ['song.mp3', '-c:a', 'libmp3lame', '-q:a', '4'],
  ['song.m4a', '-c:a', 'aac'],
  ['song.flac', '-c:a', 'flac'],
  ['song.opus', '-c:a', 'libopus'],
])
  test(`${name}: the same samples, and one picture all through`, { skip }, async () => {
    const f = join(dir, name);
    ffmpeg('-f', 'lavfi', '-i', 'aevalsrc=0.3*sin(2*PI*(200+t*30)*t)|0.2*sin(2*PI*440*t):s=48000:d=34.5', ...how, f);
    const { bytes } = await made(new Blob([readFileSync(f)]), { title: 'Harbour' });
    const v = `${f}.mp4`;
    writeFileSync(v, bytes);
    assert.equal(ffmpeg('-i', v, '-f', 'null', '-').said, '', 'no warning');
    const [a, b] = [heard(f), heard(v)];
    // All of it is there, behind an encoder's silence, and the last packet may be longer than the song.
    const before = range(1200, (i) => 2 * i).find((i) => a.every((x, k) => x === b[i + k]));
    assert.notEqual(before, undefined, `${a.length} ${b.length}`);
    assert.ok(b.length - a.length < 4 * 2880, `${a.length} ${b.length}`);
    const frames = String(ffmpeg('-i', v, '-map', '0:v', '-fps_mode', 'passthrough', '-f', 'framemd5', '-').out).split('\n').filter((l) => /^0,/.test(l));
    assert.equal(frames.length, 35);
    assert.equal(new Set(frames.map((l) => l.split(',').at(-1))).size, 1);
  });

test('the frames go on from the picture of another encoder too', { skip: skip || !has('-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:d=0.1', '-c:v', 'libx264', '-f', 'null', '-') }, async () => {
  // Frames that look at several others, weighed, with another way to count.
  for (const [i, x264] of ['ref=4:weightp=2:slices=3', 'ref=1:bframes=0:weightp=1:deblock=2,2', 'ref=2:no-deblock=1'].entries()) {
    const f = join(dir, `x${i}.mp4`);
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=1:d=3', '-c:v', 'libx264', '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-x264-params', x264, f);
    const b = new Uint8Array(readFileSync(f));
    const { packets, stbl } = track(boxAt(b, 'moov'), 0);
    const setup = boxAt(boxAt(stbl, 'stsd').subarray(8 + 8 + 78), 'avcC');
    const still = stillOf(setup, b.subarray(packets[0].at, packets[0].at + packets[0].size));
    assert.ok(still, x264);
    const song = file(...range(1300, () => mp3Frame(128).fill(0, 4))); // silence
    const { sound } = await readSongFile(song);
    const v = join(dir, `y${i}.mp4`);
    writeFileSync(v, new Uint8Array(await new Blob(await partsOf(songMp4(sound, still, {}), song, null)).arrayBuffer()));
    const r = ffmpeg('-i', v, '-map', '0:v', '-fps_mode', 'passthrough', '-f', 'framemd5', '-');
    assert.equal(r.said, '', x264);
    const frames = String(r.out).split('\n').filter((l) => /^0,/.test(l));
    assert.equal(frames.length, 34);
    assert.equal(new Set(frames.map((l) => l.split(',').at(-1))).size, 1, x264);
  }
});
