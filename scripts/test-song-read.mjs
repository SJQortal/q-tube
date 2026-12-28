// Reads songs in every format they come in (src/qt/lib/song): where each packet of sound lies and
// how long it lasts, what is silence at the ends, and that a damaged, cut or foreign file is refused
// in words, without hanging. The songs are made up here (made-songs.mjs).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-song-read.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSongFile, readSongFile, SONG_ACCEPT } from '../src/qt/lib/song/read.ts';
import { SongError } from '../src/qt/lib/song/bytes.ts';
import { opusHead, writeOgg } from '../src/qt/lib/song/ogg.ts';
import { pcmChannel } from '../src/qt/lib/song/wav.ts';
import * as make from './made-songs.mjs';
const { adts, be, box, bytes, el, file, flac, flacFrame, id3, id3Frame, infoFrame, le, moov, mp3Frame, mp4aEntry, noise, opusPacket, wav } = make;

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const total = (list) => list.reduce((a, b) => a + b, 0);
/** The packets themselves, as the reader says where they are. */
async function packets(blob, { sizes, where }) {
  const all = new Uint8Array(await new Blob(where.at.map((at, i) => blob.slice(at, at + where.size[i]))).arrayBuffer());
  let at = 0;
  return sizes.map((n) => all.subarray(at, (at += n)));
}
async function holds(blob, song, expected) {
  const got = await packets(blob, song.sound);
  assert.deepEqual(song.sound.sizes, expected.map((p) => p.length));
  got.forEach((p, i) => assert.ok(Buffer.from(p).equals(Buffer.from(expected[i])), `packet ${i}`));
}
const refused = (blob, words) =>
  assert.rejects(readSongFile(blob), (e) => {
    assert.ok(e instanceof SongError, e.stack);
    assert.match(e.message, words);
    return true;
  });
const DAMAGED = /damaged or cut off/;

test('an MP3 with the frame that says how much silence is around the song', async () => {
  const frames = range(300, (i) => mp3Frame(192, i, i % 2));
  const f = file(id3(3, [id3Frame('TIT2', [0, ...Buffer.from('Harbour')])]), infoFrame(300, 576, 1000), ...frames);
  const s = await readSongFile(f);
  await holds(f, s, frames);
  assert.equal(s.sound.where.at.length, 1);
  assert.equal(s.sound.skip, 576 + 529);
  assert.equal(s.sound.length, 300 * 1152 - 576 - 1000);
  assert.equal(s.duration, s.sound.length / 44100);
  assert.equal(s.tags.title, 'Harbour');
});

test('an MP3 of changing bitrate, longer than a piece of the file that is read at a time', async () => {
  const frames = range(3600, (i) => mp3Frame([64, 128, 192, 320][i % 4], i));
  assert.ok(total(frames.map((x) => x.length)) > 1.5 * 2 ** 20);
  const f = file(...frames);
  const s = await readSongFile(f);
  await holds(f, s, frames);
  assert.equal(s.sound.length, 3600 * 1152);
  assert.equal(s.sound.skip, 0);
});

test('an MP3 with something else in between, tags behind it and its last frame cut off', async () => {
  const frames = range(40, (i) => mp3Frame(128, i));
  const v1 = bytes('TAG', 'Old title'.padEnd(30, '\0'), 'Old artist'.padEnd(30, '\0'), new Uint8Array(65));
  const ape = bytes(noise(60), 'APETAGEX', le(2000, 4), le(92, 4), le(1, 4), le(0, 4), new Uint8Array(8));
  const f = file(noise(100), ...frames.slice(0, 20), noise(333, 5), ...frames.slice(20), ape, v1);
  const s = await readSongFile(f);
  await holds(f, s, frames);
  assert.equal(s.sound.where.at.length, 2);
  assert.deepEqual([s.tags.title, s.tags.artist], ['Old title', 'Old artist']);
  const cut = file(...frames, mp3Frame(128, 99).subarray(0, 200));
  await holds(cut, await readSongFile(cut), frames);
});

test('silence that would leave nothing of the song is not believed', async () => {
  const f = file(infoFrame(2, 4000, 4000), mp3Frame(), mp3Frame());
  const s = await readSongFile(f);
  assert.deepEqual([s.sound.skip, s.sound.length], [0, 2304]);
});

test('AAC in a plain row of frames', async () => {
  const body = range(50, (i) => noise(200 + i, i));
  const f = file(id3(3, []), ...body.map((_, i) => adts(200 + i, i)));
  const s = await readSongFile(f);
  await holds(f, s, body);
  assert.equal(s.duration, (50 * 1024) / 44100);
});

test('a FLAC: its frames are found by their headers', async () => {
  const frames = range(200, (i) => flacFrame(i, i === 199 ? 1000 : 0, i % 7 ? 0 : 9000 + i));
  const f = file(...flac(frames, 0, [4, make.comments('TITLE=Reeds', 'ARTIST=One', 'artist=Two')]));
  const s = await readSongFile(f);
  await holds(f, s, frames);
  assert.equal(s.sound.length, 199 * 4096 + 1000);
  assert.equal(s.sound.ticks.at(-1), 1000);
  assert.deepEqual([s.tags.title, s.tags.artist], ['Reeds', 'One, Two']);
});

test('a FLAC over several pieces, one that is cut off, and one that lost a frame', async () => {
  const frames = range(500, (i) => flacFrame(i, 0, 5000));
  const f = file(...flac(frames, 500 * 4096));
  await holds(f, await readSongFile(f), frames);
  const cut = f.slice(0, f.size - 100);
  const s = await readSongFile(cut);
  await holds(cut, s, frames.slice(0, -1));
  assert.equal(s.sound.length, 499 * 4096);
  const less = file(...flac(frames.filter((_, i) => i !== 9), 0));
  const t = await readSongFile(less);
  assert.equal(t.sound.length, 500 * 4096, 'the time of the lost one stays');
});

test('a FLAC with sound in it that looks like a frame further on', async () => {
  const frames = range(80, (i) => flacFrame(i, 0, 9000));
  frames[5].set(flacFrame(40).subarray(0, 6), 4000);
  // Also where a frame is missing, right before the next real one.
  frames[20].set(flacFrame(60).subarray(0, 6), 4000);
  const f = file(...flac(frames, 0));
  const s = await readSongFile(f);
  await holds(f, s, frames);
  assert.ok(s.sound.ticks.every((t) => t === 4096));
  const less = await readSongFile(file(...flac(frames.filter((_, i) => i !== 21), 0)));
  assert.equal(less.sound.sizes.length, 79);
  assert.equal(less.sound.length, 80 * 4096);
});

/** The packets of a song as Ogg, as this app writes it. */
const oggFile = (list, length, words = []) => new Blob(writeOgg(make.opusHead, list, length, words));

test('Opus in Ogg: packets of any size, over the ends of pages, and where the song ends', async () => {
  const list = range(400, (i) => opusPacket(i % 90 === 5 ? 20000 : 100 + ((i * 37) % 700), i));
  const f = oggFile(list, 400 * 960 - 312 - 500, ['TITLE=Lantern', 'ALBUM=Mill']);
  const s = await readSongFile(f);
  await holds(f, s, list);
  assert.deepEqual([s.sound.skip, s.sound.length], [312, 400 * 960 - 812]);
  assert.deepEqual([s.tags.title, s.tags.album], ['Lantern', 'Mill']);
  const cut = f.slice(0, f.size - 3000);
  const t = await readSongFile(cut);
  assert.ok(t.sound.sizes.length < 400 && t.sound.sizes.length > 300);
});

test('two songs of Opus one behind the other, as a recording of the radio has them', async () => {
  const [a, b] = [range(60, (i) => opusPacket(200, i)), range(30, (i) => opusPacket(300, i))];
  const f = new Blob([oggFile(a, 60 * 960 - 312), oggFile(b, 30 * 960 - 312)]);
  const s = await readSongFile(f);
  await holds(f, s, [...a, ...b]);
  assert.equal(s.sound.length, 90 * 960 - 312);
});

/** A page of Ogg; `flags` 2: the first one. */
const page = (granule, flags, ...list) => {
  const sizes = list.flatMap((p) => [...new Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  return bytes('OggS', 0, flags, granule < 0 ? new Uint8Array(8).fill(255) : le(granule, 8), le(9, 4), new Uint8Array(8), sizes.length, sizes, ...list);
};

test('Vorbis in Ogg, and in WebM', async () => {
  const setup = [bytes(1, 'vorbis', le(0, 4), 2, le(44100, 4), new Uint8Array(13), 1), bytes(3, 'vorbis', make.comments('TITLE=Quay')), bytes(5, 'vorbis', noise(4000))];
  const list = range(90, (i) => noise(100 + i, i));
  const f = file(page(0, 2, setup[0]), page(0, 0, setup[1], setup[2]), page(-1, 0), page(40000, 0, ...list.slice(0, 50)), page(77000, 4, ...list.slice(50)));
  const s = await readSongFile(f);
  assert.equal(s.sound.kind, 'vorbis');
  await holds(f, s, list);
  assert.deepEqual([s.sound.rate, s.sound.channels, s.sound.length, s.tags.title], [44100, 2, 77000, 'Quay']);
  assert.deepEqual(s.sound.setup.map((x) => x.length), setup.map((x) => x.length));

  const w = file(webm({ codec: 'A_VORBIS', setup: bytes(2, setup[0].length, setup[1].length, ...setup), list, seconds: 1.75 }));
  const t = await readSongFile(w);
  await holds(w, t, list);
  assert.deepEqual(t.sound.setup.map((x) => [...x]), setup.map((x) => [...x]));
  assert.equal(t.duration, 1.75);
});

/** `open`: as a browser records it. `after`: nanoseconds at the end that are not to be heard. */
function webm({ codec = 'A_OPUS', setup = make.opusHead, list, seconds, open = false, after = 0 }) {
  const track = (no, kind, name) => el(0xae, [el(0xd7, [no]), el(0x83, [kind]), el(0x86, name), el(0x63a2, setup), el(0xe1, [el(0xb5, make.float(44100)), el(0x9f, [2])])]);
  const block = (p, no = 2) => bytes(0x80 | no, 0, 0, 0x80, p);
  return bytes(
    el(0x1a45dfa3, el(0x4282, 'webm')),
    el(
      0x18538067,
      [
        el(0x1549a966, [el(0x2ad7b1, be(1e6, 3)), ...(seconds ? [el(0x4489, make.float(seconds * 1000))] : []), el(0x7ba9, 'Ferry')]),
        el(0x1654ae6b, [track(1, 1, 'V_VP9'), track(2, 2, codec)]),
        ...range(Math.ceil(list.length / 40), (c) =>
          el(0x1f43b675, [el(0xe7, [c]), el(0xa3, block(noise(50), 1)), ...list.slice(40 * c, 40 * c + 40).map((p, i, all) => (after && c * 40 + i === list.length - 1 ? el(0xa0, [el(0xa1, block(p)), el(0x75a2, be(after, 4))]) : el(0xa3, block(p))))], open)
        ),
        el(0x1254c367, el(0x7373, [el(0x67c8, [el(0x45a3, 'ARTIST'), el(0x4487, 'Three Boats')])])),
      ],
      open
    )
  );
}

test('Opus in WebM, finished or as it was recorded', async () => {
  const list = range(100, (i) => opusPacket(150 + i, i));
  for (const open of [false, true]) {
    const f = file(webm({ list, open, after: 10e6 }));
    const s = await readSongFile(f);
    await holds(f, s, list);
    assert.deepEqual([s.sound.skip, s.sound.length], [312, 100 * 960 - 312 - 480]);
    assert.deepEqual([s.tags.title, s.tags.artist], ['Ferry', 'Three Boats']);
  }
});

/** An M4A of groups of packets with something in between. */
function m4a({ first = true, count = 90, each = 10, ...more } = {}) {
  const list = range(count, (i) => noise(300 + (i % 50), i));
  const ftyp = box('ftyp', 'M4A ', be(0, 4), 'isom');
  const groups = range(Math.ceil(count / each), (g) => bytes(...list.slice(g * each, (g + 1) * each), noise(40)));
  const index = (start) => {
    let at = start;
    const places = groups.map((g) => (at += g.length) - g.length);
    return moov({ sizes: list.map((p) => p.length), at: places, each, entry: mp4aEntry(), ...more });
  };
  const mdat = box('mdat', ...groups);
  const size = index(0).length;
  return { list, blob: file(...(first ? [ftyp, index(ftyp.length + size + 8), mdat] : [ftyp, mdat, index(ftyp.length + 8)])) };
}

test('an M4A with its index first or last, and the part of it that is to be heard', async () => {
  for (const first of [true, false]) {
    const { list, blob } = m4a({ first, elst: [[2000, 1024]] });
    const s = await readSongFile(blob);
    await holds(blob, s, list);
    assert.equal(s.sound.where.at.length, 9);
    assert.deepEqual([s.sound.timescale, s.sound.skip, s.sound.length], [44100, 1024, 88200]);
  }
  const waits = m4a({ elst: [[500, -1], [1000, 2048]] });
  const s = await readSongFile(waits.blob);
  assert.deepEqual([s.sound.skip, s.sound.length], [2048, 44100]);
});

test('an M4A that is cut off is read up to there; without its index it is refused', async () => {
  const { list, blob } = m4a();
  const s = await readSongFile(blob.slice(0, blob.size - 5000));
  assert.ok(s.sound.sizes.length < list.length && s.sound.sizes.length > 60);
  const last = m4a({ first: false }).blob;
  await refused(last.slice(0, last.size - 200), DAMAGED);
});

test('an M4A that says it goes on for years is damaged', async () => {
  await refused(m4a({ ticks: 0x7fffffff }).blob, DAMAGED);
});

test('an M4A in pieces, as streams have it', async () => {
  const list = range(60, (i) => noise(200 + i, i));
  const none = ['stts', 'stsc', 'stco'].map((t) => box(t, be(0, 4), be(0, 4))).concat(box('stsz', be(0, 4), be(0, 4), be(0, 4)));
  const start = bytes(box('ftyp', 'iso5', be(0, 4)), moov({ sizes: [], at: [], entry: mp4aEntry(), tables: none, extra: [box('mvex', box('trex', be(0, 4), be(1, 4), be(1, 4), be(1024, 4), be(0, 4), be(0, 4)))] }));
  const piece = (part) => {
    const moof = (offset) => box('moof', box('mfhd', be(0, 4), be(1, 4)), box('traf', box('tfhd', be(0x020000, 4), be(1, 4)), box('trun', be(0x000201, 4), be(part.length, 4), be(offset, 4), ...part.map((p) => be(p.length, 4)))));
    return bytes(moof(moof(0).length + 8), box('mdat', ...part));
  };
  const f = file(start, piece(list.slice(0, 25)), piece(list.slice(25)));
  const s = await readSongFile(f);
  await holds(f, s, list);
  assert.equal(s.sound.length, 60 * 1024);
});

test('FLAC and Opus in an M4A: only what their decoder needs goes on, not the notes beside it', async () => {
  const head = bytes(new Uint8Array(6), be(1, 2), new Uint8Array(8), be(2, 2), be(16, 2), be(0, 4), be(44100, 2), be(0, 2));
  const info = make.streamInfo(90 * 1024);
  const notes = make.comments('TITLE=Ferry', 'COMMENT=write to me at home');
  const fLaC = box('fLaC', head, box('dfLa', be(0, 4), 0, be(34, 3), info, 0x84, be(notes.length, 3), notes));
  const plain = await readSongFile(file(...flac([flacFrame(0)], 4096)));
  const { list, blob } = m4a({ entry: fLaC });
  const s = await readSongFile(blob);
  await holds(blob, s, list);
  assert.equal(s.sound.entry.length, plain.sound.entry.length);
  assert.deepEqual([...s.sound.entry.slice(-34)], [...info]);

  const dOps = box('dOps', 0, 2, be(312, 2), be(48000, 4), be(0, 2), 0);
  const opus = await readSongFile(m4a({ entry: box('Opus', head, dOps, box('free', 'write to me at home')) }).blob);
  assert.deepEqual([...opus.sound.entry.slice(-dOps.length)], [...dOps]);
  await refused(m4a({ entry: box('fLaC', head) }).blob, DAMAGED);
  await refused(m4a({ entry: box('Opus', head) }).blob, DAMAGED);
});

test('songs that would not play say why', async () => {
  await refused(m4a({ entry: mp4aEntry('drms') }).blob, /copy-protected/);
  await refused(m4a({ entry: mp4aEntry('alac') }).blob, /Apple Lossless \(ALAC\)/);
  await refused(m4a({ entry: mp4aEntry('mp4a', 0xa5) }).blob, /AC-3/);
  await refused(file('FORM', be(100, 4), 'AIFFCOMM', noise(100)), /AIFF/);
  await refused(file([0x30, 0x26, 0xb2, 0x75], noise(200)), /WMA/);
  await refused(file('wvpk', noise(200)), /WavPack/);
  await refused(file(wav(noise(100), { kind: 7, bits: 8 })), /WAV \(µ-law\)/);
  await refused(file(noise(5000)), /not a song that Q-Tube can read/);
  await refused(file('just some words'), /not a song/);
  await refused(new Blob([]), /empty/);
  await refused(file(page(0, 2, bytes(0x80, 'theora', noise(40)))), /no sound/);
});

test('a WAV: whole numbers and floating ones, and a size that was never written', async () => {
  const values = [0, 0.5, -1, 0.25, -0.5, 0.75];
  const kinds = [
    [1, 8, (x) => [128 + x * 128]],
    [1, 16, (x) => le((x * 32768 + 65536) % 65536, 2)],
    [1, 24, (x) => le((x * 2 ** 23 + 2 ** 24) % 2 ** 24, 3)],
    [1, 32, (x) => le((x * 2 ** 31 + 2 ** 32) % 2 ** 32, 4)],
    [3, 32, (x) => new Uint8Array(new Float32Array([x]).buffer)],
    [3, 64, (x) => new Uint8Array(new Float64Array([x]).buffer)],
  ];
  for (const [kind, bits, write] of kinds) {
    const data = bytes(...values.map(write));
    for (const said of [data.length, 0, 0xffffffff]) {
      const f = file(wav(data, { kind, bits, said }));
      const { sound } = await readSongFile(f);
      assert.equal(sound.length, 3);
      const b = new Uint8Array(await f.slice(sound.at, sound.at + sound.size).arrayBuffer());
      assert.deepEqual([...pcmChannel(b, sound, 0)], [0, -1, -0.5], `${bits} bits`);
      assert.deepEqual([...pcmChannel(b, sound, 1)], [0.5, 0.25, 0.75], `${bits} bits`);
    }
  }
  const tags = bytes('INFO', 'INAM', le(5, 4), 'Shed\0', 0, 'IART', le(4, 4), 'Oars');
  const { tags: read } = await readSongFile(file(wav(new Uint8Array(400), { more: [bytes('LIST', le(tags.length, 4), tags)] })));
  assert.deepEqual([read.title, read.artist], ['Shed', 'Oars']);
});

test('a WAV with a lot of nothing behind it is not looked through to its end', async () => {
  const all = file(wav(noise(4000)), new Uint8Array(12 << 20));
  let reads = 0;
  const s = await readSongFile({ size: all.size, slice: (from, to) => (reads++, all.slice(from, to)) });
  assert.equal(s.sound.length, 1000);
  assert.equal(reads, 1);
});

test('no file, however damaged, hangs the reader or gets another error than ours', async () => {
  const frames = range(30, (i) => flacFrame(i, 0, 50));
  const songs = [
    file(id3(4, [id3Frame('TIT2', [3, 65])]), infoFrame(20, 576, 700), ...range(20, (i) => mp3Frame(128, i))),
    file(...range(20, (i) => adts(150, i))),
    file(...flac(frames, 0, [4, make.comments('TITLE=A')], [6, make.flacPicture(3, make.png())])),
    oggFile(range(60, (i) => opusPacket(120, i)), 50000, ['TITLE=A']),
    file(webm({ list: range(50, (i) => opusPacket(80, i)), after: 1e6 })),
    m4a({ count: 30, elst: [[500, 1024]] }).blob,
    file(wav(noise(2000))),
  ];
  let x = 12345;
  const dice = (n) => (x = (x * 48271) % 2147483647) % n;
  let read = 0;
  for (const song of songs) {
    const good = new Uint8Array(await song.arrayBuffer());
    for (let i = 0; i < 250; i++) {
      const bad = good.slice(0, i % 3 ? good.length : 1 + dice(good.length));
      // Most of what a reader believes is at the start.
      for (let k = 0; k < 1 + (i % 4); k++) bad[dice(i % 2 ? Math.min(700, bad.length) : bad.length)] = [0, 255, 127, 128, dice(256)][dice(5)];
      try {
        const s = await readSongFile(new Blob([bad]));
        assert.ok(s.duration > 0 && Number.isFinite(s.duration), 'a length');
        if ('where' in s.sound) {
          assert.ok(s.sound.where.at.every((at, j) => at >= 0 && at + s.sound.where.size[j] <= bad.length), 'inside the file');
          assert.equal(total(s.sound.where.size), total(s.sound.sizes));
        }
        read++;
      } catch (e) {
        assert.ok(e instanceof SongError, e.stack);
      }
    }
  }
  assert.ok(read > 300, `${read} were still read`);
});

test('reading stops when it is told to, and says how far it is', async () => {
  const f = file(...range(3000, (i) => mp3Frame(320, i)));
  const heard = [];
  await readSongFile(f, { onProgress: (x) => heard.push(x) });
  assert.ok(heard.length > 2 && heard.every((v) => v >= 0 && v <= 1));
  const stop = new AbortController();
  await assert.rejects(readSongFile(f, { signal: stop.signal, onProgress: () => stop.abort() }), { name: 'AbortError' });
});

test('a file that is gone since it was picked says so', async () => {
  const gone = { size: 5000, slice: () => ({ arrayBuffer: () => Promise.reject(new DOMException('x', 'NotReadableError')) }) };
  await refused(gone, /can no longer be read/);
});

test('which picked files are songs', () => {
  const is = (name, type = '') => isSongFile({ name, type });
  for (const [n, t] of [['a.mp3', 'audio/mpeg'], ['a.xyz', 'audio/x-something'], ['a.FLAC'], ['a.opus', 'application/octet-stream'], ['a.ogg', 'application/ogg'], ['a.m4a']]) assert.ok(is(n, t), n);
  for (const [n, t] of [['a.mp4', 'video/mp4'], ['a.webm', 'video/webm'], ['a.ogv', 'video/ogg'], ['a.mp4'], ['a.webm'], ['a.jpg', 'image/jpeg'], ['mp3'.repeat(2)], ['a.mp3', 'text/plain']]) assert.ok(!is(n, t), n);
  assert.ok(SONG_ACCEPT.startsWith('audio/*,.mp3,.m4a,'));
});

test('the head of an Ogg file comes back out of the box an MP4 has', async () => {
  const s = await readSongFile(oggFile(range(20, (i) => opusPacket(50, i)), 9000));
  const box = s.sound.entry.subarray(36 + 8);
  assert.deepEqual([...opusHead(box)], [...make.opusHead]);
});
