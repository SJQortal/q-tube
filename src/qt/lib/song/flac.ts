// The frames of a FLAC. Nothing in the file says how long a frame is, so the next one is looked for:
// its header tells its place in the song and has a checksum.
import { full, written } from '../mp4Boxes.ts';
import { be, damaged, joined, letters, type Source } from './bytes.ts';
import { soundEntry } from './mp3.ts';
import { addStretch, sum, type Packed } from './sound.ts';
import { TAGS_MAX, vorbisComments, vorbisTags, type SongTags } from './tags.ts';

/** What the file says about its sound at the start (STREAMINFO): 34 bytes. */
export interface Info {
  bytes: Uint8Array;
  rate: number;
  channels: number;
  bits: number;
  /** Samples, 0 when not known. */
  length: number;
}

export function flacInfo(b: Uint8Array): Info | null {
  const rate = be(b, 10, 3) >> 4;
  if (b.length < 34 || !rate) return null;
  return {
    bytes: b.slice(0, 34),
    rate,
    channels: ((b[12] >> 1) & 7) + 1,
    bits: (((b[12] & 1) << 4) | (b[13] >> 4)) + 1,
    length: (b[13] & 15) * 2 ** 32 + be(b, 14, 4),
  };
}

const table = (bits: number, poly: number) =>
  Uint16Array.from({ length: 256 }, (_, i) => {
    let c = i << (bits - 8);
    for (let k = 0; k < 8; k++)
      c = (c << 1) ^ (c & (1 << (bits - 1)) ? poly : 0);
    return c & (2 ** bits - 1);
  });
const CRC8 = table(8, 0x07);
const CRC16 = table(16, 0x8005);

const crc16 = (b: Uint8Array) =>
  b.reduce((c, x) => ((c << 8) & 0xffff) ^ CRC16[(c >> 8) ^ x], 0);

interface Frame {
  samples: number;
  /** Which frame it is, or with frames of different lengths which sample it begins with. */
  number: number;
  varies: boolean;
}

/** The longest header: 4 bytes, 7 of the number, 2 and 2 of sizes, the checksum. */
const HEAD = 16;
/** No frame is as long as this. */
const FRAME_MAX = 1 << 24;

/** The frame that begins here, null when none does. */
export function flacFrame(b: Uint8Array, at = 0): Frame | null {
  if (b[at] !== 0xff || (b[at + 1] & 0xfe) !== 0xf8) return null;
  const size = b[at + 2] >> 4;
  const rate = b[at + 2] & 15;
  if (!size || rate === 15 || b[at + 3] >> 4 > 10 || b[at + 3] & 1) return null;
  // The number is written like a letter in UTF-8.
  let p = at + 4;
  let number = b[p++];
  let more = 0;
  while (number & (0x80 >> more)) more++;
  if (more === 1 || more > 7) return null;
  if (more) {
    number &= 0xff >> (more + 1);
    for (let i = 1; i < more; i++) {
      if ((b[p] & 0xc0) !== 0x80) return null;
      number = number * 64 + (b[p++] & 63);
    }
  }
  let samples = size === 1 ? 192 : size < 6 ? 576 << (size - 2) : 1 << size;
  if (size === 6) samples = b[p++] + 1;
  if (size === 7) {
    samples = be(b, p, 2) + 1;
    p += 2;
  }
  p += rate === 12 ? 1 : rate > 12 ? 2 : 0;
  let crc = 0;
  for (let i = at; i < p; i++) crc = CRC8[crc ^ b[i]];
  return p < b.length && crc === b[p]
    ? { samples, number, varies: Boolean(b[at + 1] & 1) }
    : null;
}

/** The "fLaC" sound entry of an MP4. */
export const flacEntry = (info: Info) =>
  soundEntry(
    'fLaC',
    info,
    full('dfLa', 0, 0, (w) => {
      w.bytes(Uint8Array.of(0x80, 0, 0, 34)); // STREAMINFO, the last one
      w.bytes(info.bytes);
    })
  );

/** The parts before the sound: STREAMINFO, the tags, and where the sound begins. */
async function readHead(src: Source, from: number) {
  let at = from + 4;
  let info: Info | null = null;
  let comments: Uint8Array | null = null;
  const pictures: Uint8Array[] = [];
  for (;;) {
    const b = await src.at(at, 4);
    if (b.length < 4) throw damaged();
    const kind = b[0] & 127;
    const size = be(b, 1, 3);
    at += 4;
    const body = async () =>
      size <= TAGS_MAX ? await src.exactly(at, size) : null;
    if (kind === 0) info = flacInfo((await body()) ?? new Uint8Array());
    else if (kind === 4) comments = await body();
    else if (kind === 6) {
      const p = await body();
      if (p) pictures.push(p);
    }
    at += size;
    if (b[0] & 128) break;
  }
  if (!info) throw damaged();
  return { info, at, tags: vorbisTags(comments ?? new Uint8Array(), pictures) };
}

export const isFlac = (b: Uint8Array) => letters(b, 0, 4) === 'fLaC';

/** A FLAC that begins at `from`. */
export async function readFlac(
  src: Source,
  from: number,
  end: number
): Promise<{ sound: Packed; tags: SongTags }> {
  const { info, at: start, tags } = await readHead(src, from);
  const first = flacFrame(await src.at(start, HEAD));
  if (!first) throw damaged();
  /** Where in the song a frame begins, in samples. */
  const place = (f: Frame) => (f.varies ? f.number : f.number * first.samples);
  // A song cut out of a longer one may count on from there.
  const zero = place(first);

  const starts = [start];
  const places = [0];
  let last = first;
  /** One further on than the next should be: with the frames before it damaged, or no frame at all. */
  let maybe: { at: number; frame: Frame } | null = null;
  const add = (at: number, frame: Frame) => {
    starts.push(at);
    places.push(place(frame) - zero);
    last = frame;
    maybe = null;
  };
  for (let at = start + 1; at < end;) {
    const b = (await src.at(at, HEAD)).subarray(0, end - at);
    const whole = at + b.length >= end;
    let next = b.indexOf(0xff);
    for (; next >= 0; next = b.indexOf(0xff, next + 1)) {
      // The rest of this header is in the next piece of the file.
      if (next + HEAD > b.length && !whole) break;
      const f = flacFrame(b, next);
      if (!f || f.varies !== first.varies) continue;
      const ahead = place(f) - zero - places[places.length - 1];
      if (ahead === last.samples) add(at + next, f);
      else if (maybe && place(f) === place(maybe.frame) + maybe.frame.samples) {
        // Sound looks like a frame once in a hundred songs, but not twice in a row.
        add(maybe.at, maybe.frame);
        add(at + next, f);
      } else if (ahead > last.samples && ahead <= 64 * last.samples)
        maybe = { at: at + next, frame: f };
    }
    at += next < 0 ? b.length : next;
  }
  places.push(places[places.length - 1] + last.samples);
  // The last frame ends where the file does. Its own checksum says whether all of it is here.
  const lastAt = starts[starts.length - 1];
  const tail =
    end - lastAt <= FRAME_MAX ? await src.exactly(lastAt, end - lastAt) : null;
  let stop = end;
  if (!tail || crc16(tail)) {
    stop = starts.pop()!;
    places.pop();
  }
  if (!starts.length) throw damaged();
  const sizes = starts.map((x, i) => (starts[i + 1] ?? stop) - x);
  const where = { at: [] as number[], size: [] as number[] };
  addStretch(where, start, sum(sizes));
  return {
    sound: {
      entry: flacEntry(info),
      timescale: info.rate,
      sizes,
      ticks: sizes.map((_, i) => places[i + 1] - places[i]),
      where,
      skip: 0,
      length: places[places.length - 1],
    },
    tags,
  };
}

/** What a FLAC file has before its frames. */
export function flacStart(
  info: Uint8Array,
  comments: readonly string[]
): Uint8Array<ArrayBuffer> {
  const words = vorbisComments(comments);
  return joined([
    Uint8Array.of(0x66, 0x4c, 0x61, 0x43, 0, 0, 0, 34),
    info,
    written((w) => w.u32(0x84000000 + words.length)), // the last part
    words,
  ]);
}
