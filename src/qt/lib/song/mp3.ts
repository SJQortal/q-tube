// The frames of an MP3 (MPEG-1, 2 and 2.5, layer III), and the frame at its start that says how much
// silence the encoder put around the song. They go into an MP4 as they are, and back out of one
// (lib/audio.ts).
import { box, full, written } from '../mp4Boxes.ts';
import { be, damaged, letters, type Source } from './bytes.ts';
import { addStretch, sum, type Packed } from './sound.ts';

const RATES = [44100, 48000, 32000];
/** Kilobits a second, MPEG-1 and the later ones. */
const BITRATES = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];
/** What every decoder puts before the sound on top of the encoder's own silence. */
export const DECODER_DELAY = 529;
/** So far into the file its first frame is looked for. */
const LOOK = 1 << 20;

export interface Frame {
  size: number;
  /** Samples: 1152, or 576 from MPEG-2 on. */
  samples: number;
  rate: number;
  channels: number;
  /** Where a Xing frame has its word. */
  xingAt: number;
}

/** The frame that begins here, null when none does. */
export function mp3Frame(b: Uint8Array, at = 0): Frame | null {
  if (b[at] !== 0xff || (b[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[at + 1] >> 3) & 3; // 3: MPEG-1, 2: MPEG-2, 0: MPEG-2.5
  const bits = b[at + 2] >> 4;
  const rateNo = (b[at + 2] >> 2) & 3;
  if (version === 1 || ((b[at + 1] >> 1) & 3) !== 1) return null;
  if (!bits || bits === 15 || rateNo === 3) return null;
  const first = version === 3;
  const rate = RATES[rateNo] >> (first ? 0 : version === 2 ? 1 : 2);
  const bitrate = BITRATES[first ? 0 : 1][bits] * 1000;
  const mono = b[at + 3] >> 6 === 3;
  return {
    size:
      Math.floor(((first ? 144 : 72) * bitrate) / rate) +
      ((b[at + 2] >> 1) & 1),
    samples: first ? 1152 : 576,
    rate,
    channels: mono ? 1 : 2,
    xingAt: 4 + (first ? (mono ? 17 : 32) : mono ? 9 : 17),
  };
}

/** Where the next frame begins, from a place on: one that others follow, for sound looks like one too. */
async function findFrame(src: Source, from: number, end: number) {
  const last = Math.min(end, from + LOOK);
  for (let at = from; at < last;) {
    const b = await src.at(at, 4);
    const next = b.subarray(0, last - at).indexOf(0xff);
    if (next < 0) {
      at += b.length;
      continue;
    }
    at += next;
    const f = mp3Frame(await src.at(at, 4));
    let follow = at + (f?.size ?? 0);
    let good = Boolean(f) && follow <= end;
    for (let i = 0; good && i < 2 && follow + 4 <= end; i++) {
      const g = mp3Frame(await src.at(follow, 4));
      good = g?.rate === f!.rate && g.samples === f!.samples;
      follow += g?.size ?? 0;
    }
    if (good) return at;
    at++;
  }
  return -1;
}

/** Whether these first bytes are an MP3's: two frames, one after the other. */
export const isMp3 = async (src: Source, from: number, end: number) =>
  (await findFrame(src, from, Math.min(end, from + (1 << 16)))) >= 0;

/** An encoder's own frame at the start: no sound, only how long the song is. Null: it is sound. */
export function lengthFrame(
  b: Uint8Array,
  f: Frame
): { before: number; after: number } | null {
  if (letters(b, 36, 4) === 'VBRI') return { before: 0, after: 0 };
  if (!/^(Xing|Info)$/.test(letters(b, f.xingAt, 4))) return null;
  const flags = b[f.xingAt + 7];
  const at =
    f.xingAt +
    8 +
    (flags & 1 ? 4 : 0) +
    (flags & 2 ? 4 : 0) +
    (flags & 4 ? 100 : 0) +
    (flags & 8 ? 4 : 0);
  // Only these encoders are known to say how much silence there is.
  if (at + 24 > f.size || !/^(LAME|Lavf|Lavc)$/.test(letters(b, at, 4)))
    return { before: 0, after: 0 };
  const both = be(b, at + 21, 3);
  return { before: both >> 12, after: both & 4095 };
}

/** The "esds" box of a sound entry: which kind it is, and what its decoder needs to know first. */
export function esds(type: number, bitrate: number, setup?: Uint8Array) {
  const part = (tag: number, body: Uint8Array) =>
    written((w) => {
      w.u8(tag);
      w.u8(body.length);
      w.bytes(body);
    });
  const decoder = written((w) => {
    w.u8(type);
    w.u8(0x15); // sound
    w.u8(0);
    w.u16(0); // how much it buffers: not known
    w.u32(bitrate);
    w.u32(bitrate);
    if (setup) w.bytes(part(5, setup));
  });
  return full('esds', 0, 0, (w) =>
    w.bytes(
      part(
        3,
        written((d) => {
          d.u16(0);
          d.u8(0);
          d.bytes(part(4, decoder));
          d.bytes(part(6, Uint8Array.of(2)));
        })
      )
    )
  );
}

/** A sound entry of an MP4. */
export const soundEntry = (
  type: string,
  o: { channels: number; bits?: number; rate: number },
  ...more: Uint8Array[]
) =>
  box(
    type,
    written((w) => {
      w.zeros(6);
      w.u16(1);
      w.zeros(8);
      w.u16(o.channels);
      w.u16(o.bits ?? 16);
      w.zeros(4);
      // 16 bits is all there is for the rate: one twice that is told halved, and the sound knows it.
      let rate = o.rate;
      while (rate > 0xffff) rate /= 2;
      w.u16(Math.floor(rate));
      w.u16(0);
    }),
    ...more
  );

/** Every frame between two places of the file. */
export async function readMp3(
  src: Source,
  from: number,
  end: number
): Promise<Packed> {
  let at = await findFrame(src, from, end);
  if (at < 0) throw damaged();
  const first = mp3Frame(await src.at(at, 4))!;
  const silence = lengthFrame(await src.at(at, first.size), first);
  if (silence) at += first.size;

  const sizes: number[] = [];
  const where = { at: [] as number[], size: [] as number[] };
  let bytes = 0;
  while (at + 4 <= end) {
    const f = mp3Frame(await src.at(at, 4));
    if (!f || f.rate !== first.rate || f.samples !== first.samples) {
      // Something else in between (a tag, a gap): go on at the next frame.
      at = await findFrame(src, at + 1, end);
      if (at < 0) break;
      continue;
    }
    // Cut off in the middle of its last frame.
    if (at + f.size > end) break;
    sizes.push(f.size);
    addStretch(where, at, f.size);
    bytes += f.size;
    at += f.size;
  }
  const all = sizes.length * first.samples;
  // Most of it is no sound, or another kind of it than at the start.
  if (!all || bytes < (end - from) / 2) throw damaged();
  // The silence that the encoder says it added, and the decoder's own.
  let skip = silence?.before ? silence.before + DECODER_DELAY : 0;
  let length =
    all - skip - (skip ? Math.max(0, silence!.after - DECODER_DELAY) : 0);
  if (length <= 0) [skip, length] = [0, all];
  const bitrate = Math.round((bytes * 8 * first.rate) / all);
  return {
    entry: soundEntry(
      'mp4a',
      first,
      esds(first.samples === 1152 ? 0x6b : 0x69, bitrate)
    ),
    timescale: first.rate,
    sizes,
    ticks: sizes.map(() => first.samples),
    where,
    skip,
    length,
  };
}

/**
 * The frame that goes before an MP3's own: how many there are and their bytes, so that players know
 * its length, and the silence at both ends. `first` is the beginning of the first frame of sound.
 */
export function newLengthFrame(
  first: Uint8Array,
  sizes: readonly number[],
  skip: number,
  length: number
): Uint8Array<ArrayBuffer> | null {
  const frames = sizes.length;
  // Frames of a steady bitrate differ by one byte at most.
  const steady = sizes.every((n) => Math.abs(n - sizes[0]) <= 1);
  const like = mp3Frame(first);
  if (!like) return null;
  const head = first.slice(0, 4);
  head[1] |= 1; // no checksum
  // The smallest frame that has room for it.
  for (let bits = 1; bits < 15; bits++) {
    head[2] = (bits << 4) | (head[2] & 0x0d);
    const f = mp3Frame(head)!;
    if (f.size < f.xingAt + 8 + 8 + 24 + 12) continue;
    const after = Math.max(0, frames * f.samples - skip - length);
    const frame = new Uint8Array(f.size);
    frame.set(head);
    const known = skip > DECODER_DELAY;
    frame.set(
      written((w) => {
        w.str(steady ? 'Info' : 'Xing');
        w.u32(3); // it says the frames and the bytes
        w.u32(frames);
        w.u32(sum(sizes) + f.size);
        if (!known) return;
        // Players believe what is said about the silence only from the encoders they know.
        w.str('Lavf');
        w.zeros(17);
        const before = Math.min(4095, skip - DECODER_DELAY);
        const both = (before << 12) | Math.min(4095, after + DECODER_DELAY);
        w.u8(both >> 16);
        w.u16(both & 0xffff);
      }),
      f.xingAt
    );
    return frame;
  }
  return null;
}
