// Made-up songs for the tests, byte by byte: small files in the formats people have songs in, with
// nothing in them that a decoder would call music. And one real picture as an encoder gives it.
import { inflateRawSync } from 'node:zlib';

export const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'number' ? [p] : typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : [...p])));
export const be = (n, size) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** (size - 1 - i)) % 256);
export const le = (n, size) => be(n, size).reverse();
/** A row of bytes that is different for every `seed`, without one that looks like the start of a frame. */
export const noise = (size, seed = 1) => {
  let x = seed * 7919 + 1;
  return Uint8Array.from({ length: size }, () => (x = (x * 16807) % 2147483647) % 251);
};
export const file = (...parts) => new Blob(parts.map((p) => (typeof p === 'string' || Array.isArray(p) ? bytes(p) : p)));

// ---------------------------------------------------------------- MP3

const BITS = { 128: 9, 192: 11, 320: 14, 64: 5 };
/** One frame, 44100 a second and stereo. `kbit`: its bitrate. */
export function mp3Frame(kbit = 128, seed = 1, pad = 0) {
  const b = noise(Math.floor((144 * kbit * 1000) / 44100) + pad, seed);
  b.set([0xff, 0xfb, (BITS[kbit] << 4) | (pad << 1), 0x44]);
  return b;
}
/** What an encoder writes before the song: how many frames, and the silence at both ends. */
export function infoFrame(frames, before, after, name = 'Info') {
  const b = new Uint8Array(417);
  b.set([0xff, 0xfb, 0x90, 0x44]);
  b.set(bytes(name, [0, 0, 0, 1], be(frames, 4), 'LAME3.100', new Uint8Array(12), be((before << 12) | after, 3)), 36);
  return b;
}
export const id3 = (version, frames, flags = 0) => {
  const body = bytes(...frames);
  const n = body.length;
  return bytes('ID3', version, 0, flags, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127, body);
};
export const id3Frame = (name, body, flags = 0) => bytes(name, be(body.length, 4), 0, flags, body);

// ---------------------------------------------------------------- AAC, FLAC

/** 44100 a second, stereo. */
export const adts = (size, seed = 1) => {
  const n = size + 7;
  return bytes(0xff, 0xf1, 0x50, 0x80 | (n >> 11), (n >> 3) & 255, ((n & 7) << 5) | 0x1f, 0xfc, noise(size, seed));
};

const crc = (b, bits, poly) => {
  let c = 0;
  for (const x of b) {
    c ^= x << (bits - 8);
    for (let i = 0; i < 8; i++) c = ((c << 1) ^ (c & (1 << (bits - 1)) ? poly : 0)) & (2 ** bits - 1);
  }
  return c;
};
/** A frame of 4096 samples (or `last`), stereo, 16 bits: each side stays at one value. `more` bytes make it longer. */
export function flacFrame(no, last = 0, more = 0) {
  const number = no < 128 ? [no] : [0xc0 | (no >> 6), 0x80 | (no & 63)];
  const head = bytes(0xff, 0xf8, last ? 0x79 : 0xc9, 0x18, number, last ? be(last - 1, 2) : []);
  const body = bytes(head, crc(head, 8, 0x07), 0, be(no * 37, 2), 0, be(0xff00 + (no % 200), 2), noise(more, no));
  return bytes(body, be(crc(body, 16, 0x8005), 2));
}
export const streamInfo = (samples) => bytes(be(4096, 2), be(4096, 2), new Uint8Array(6), be((44100 << 4) | (1 << 1), 3), 0xf0, be(samples, 4), new Uint8Array(16));
export const flac = (frames, samples, ...more) => {
  const blocks = [[0, streamInfo(samples)], ...more];
  return [bytes('fLaC', ...blocks.map(([kind, b], i) => bytes(kind | (i === blocks.length - 1 ? 128 : 0), be(b.length, 3), b))), ...frames];
};
export const comments = (...list) => bytes(le(4, 4), 'test', le(list.length, 4), ...list.map((x) => bytes(le(Buffer.from(x).length, 4), [...Buffer.from(x)])));
export const flacPicture = (use, data) => bytes(be(use, 4), be(9, 4), 'image/png', be(0, 4), new Uint8Array(16), be(data.length, 4), data);

/** The smallest thing that begins as a picture does; `n` tells one from another. */
export const png = (n = 1) => bytes(0x89, 'PNG\r\n\x1a\n', new Uint8Array(20), n);

// ---------------------------------------------------------------- MP4, WebM, WAV

export const box = (type, ...body) => {
  const b = bytes(...body);
  return bytes(be(b.length + 8, 4), type, b);
};
/** An index of sound: `sizes` of its packets, `at` where each group of `each` begins. */
export function moov({ sizes, at, each, entry, ticks = 1024, rate = 44100, elst, more = [], tables, extra = [] }) {
  const all = sizes.length * ticks;
  return box(
    'moov',
    box('mvhd', new Uint8Array(12), be(1000, 4), be(Math.round((all / rate) * 1000), 4), new Uint8Array(80)),
    box(
      'trak',
      box('tkhd', new Uint8Array(12), be(1, 4), new Uint8Array(68)),
      ...(elst ? [box('edts', box('elst', be(0, 4), be(elst.length, 4), ...elst.map(([long, from]) => bytes(be(long, 4), from < 0 ? [255, 255, 255, 255] : be(from, 4), be(65536, 4)))))] : []),
      box(
        'mdia',
        box('mdhd', new Uint8Array(12), be(rate, 4), be(all, 4), be(0, 4)),
        box('hdlr', new Uint8Array(8), 'soun', new Uint8Array(13)),
        box(
          'minf',
          box(
            'stbl',
            box('stsd', be(0, 4), be(1, 4), entry),
            ...(tables ?? [
              box('stts', be(0, 4), be(1, 4), be(sizes.length, 4), be(ticks, 4)),
              box('stsc', be(0, 4), be(1, 4), be(1, 4), be(each, 4), be(1, 4)),
              box('stsz', be(0, 4), be(0, 4), be(sizes.length, 4), ...sizes.map((n) => be(n, 4))),
              box('stco', be(0, 4), be(at.length, 4), ...at.map((n) => be(n, 4))),
            ])
          )
        )
      )
    ),
    ...extra,
    ...more
  );
}
export const mp4aEntry = (type = 'mp4a', kind = 0x40) => box(type, new Uint8Array(6), be(1, 2), new Uint8Array(8), be(2, 2), be(16, 2), be(0, 4), be(44100, 2), be(0, 2), box('esds', be(0, 4), 3, 25, 0, 1, 0, 4, 17, kind, 0x15, new Uint8Array(11), 5, 2, 0x12, 0x10, 6, 1, 2));

/** An element of WebM. `open`: its size was never told. */
export const el = (id, body, open = false) => {
  const b = Array.isArray(body) ? bytes(...body) : bytes(body);
  return bytes(be(id, Math.ceil(id.toString(16).length / 2)), open ? [1, 255, 255, 255, 255, 255, 255, 255] : bytes(0x10 | (b.length >> 24), be(b.length % 2 ** 24, 3)), b);
};
export const float = (x) => new Uint8Array(new Float64Array([x]).buffer).reverse();

/** `kind` 1: whole numbers, 3: floating ones. `data` as it is in the file. */
export const wav = (data, { kind = 1, channels = 2, rate = 44100, bits = 16, more = [], said = data.length } = {}) =>
  bytes('RIFF', le(36 + data.length, 4), 'WAVEfmt ', le(16, 4), le(kind, 2), le(channels, 2), le(rate, 4), le((rate * channels * bits) / 8, 4), le((channels * bits) / 8, 2), le(bits, 2), ...more, 'data', le(said, 4), data);

export const opusHead = bytes('OpusHead', 1, 2, le(312, 2), le(48000, 4), le(0, 2), 0);
/** 20 ms of Opus. */
export const opusPacket = (size, seed = 1) => bytes(0xfc, noise(size - 1, seed));

// ---------------------------------------------------------------- the picture

/** What a browser's encoder said about itself, and its picture of three grey areas, 1280 x 720. */
export const PICTURE = {
  setup: new Uint8Array(Buffer.from('AULAH//hABJnQsAfjGgFAFumoCAgIPCIRqABAARozjyA', 'base64')),
  key: new Uint8Array(
    inflateRawSync(
      Buffer.from(
        'Y2Bg+pS6g4FF8P//H1UaDIKfkjYVUROUdl2PLR1Fo2gwoQoGBmb2VIYKPQZGlvr//+S6GFhqZqyZQ00wN2nraEiPIuwo/r/8gyYNht+n+/f9fo8L7f/P8I9DqYGhIXzPDdyq9v1+Lbpu12s8SByvWx4wMDD9TmWw4W5gcJT//799UQNDA/9k4sCH/39sRRhY2PYQmSVGo34UDTIUx8DA5JHKINb0gEHA/f//hy8WMCgwPyEO/LH/z+/KwMi4Xp04MBrawxs1AAA=',
        'base64'
      )
    )
  ),
};
