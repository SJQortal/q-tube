// AAC as it comes from the radio or out of a video: a plain row of frames (ADTS), each with a small
// header of its own that an MP4 has no place for.
import { damaged, type Source } from './bytes.ts';
import { esds, soundEntry } from './mp3.ts';
import { addStretch, sum, type Packed } from './sound.ts';

const RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
  8000, 7350,
];
/** Samples in a frame. */
const SAMPLES = 1024;
const LOOK = 1 << 16;

interface Frame {
  size: number;
  head: number;
  /** What the decoder has to know: the same in every frame. */
  setup: Uint8Array;
  rate: number;
  channels: number;
}

function adts(b: Uint8Array): Frame | null {
  if (b.length < 7 || b[0] !== 0xff || (b[1] & 0xf6) !== 0xf0) return null;
  const rateNo = (b[2] >> 2) & 15;
  const channels = ((b[2] & 1) << 2) | (b[3] >> 6);
  const size = ((b[3] & 3) << 11) | (b[4] << 3) | (b[5] >> 5);
  const head = b[1] & 1 ? 7 : 9;
  // Several packets in one frame are rare, and could not be told apart.
  if (!RATES[rateNo] || !channels || size <= head || b[6] & 3) return null;
  const kind = (b[2] >> 6) + 1;
  return {
    size,
    head,
    setup: Uint8Array.of(
      (kind << 3) | (rateNo >> 1),
      ((rateNo & 1) << 7) | (channels << 3)
    ),
    rate: RATES[rateNo],
    channels: channels === 7 ? 8 : channels,
  };
}

const alike = (a: Frame, b: Frame | null) =>
  a.setup[0] === b?.setup[0] && a.setup[1] === b.setup[1];

async function findFrame(src: Source, from: number, end: number) {
  const last = Math.min(end - 7, from + LOOK);
  for (let at = from; at <= last; at++) {
    const b = await src.at(at, 7);
    const skip = b.indexOf(0xff);
    if (skip) {
      at += (skip < 0 ? b.length : skip) - 1;
      continue;
    }
    const f = adts(b);
    if (!f || at + f.size > end) continue;
    if (at + f.size + 7 > end) return at;
    if (alike(f, adts(await src.at(at + f.size, 7)))) return at;
  }
  return -1;
}

export const isAac = async (src: Source, from: number, end: number) =>
  (await findFrame(src, from, end)) >= 0;

export async function readAac(
  src: Source,
  from: number,
  end: number
): Promise<Packed> {
  let at = await findFrame(src, from, end);
  if (at < 0) throw damaged();
  const first = adts(await src.at(at, 7))!;
  const sizes: number[] = [];
  const where = { at: [] as number[], size: [] as number[] };
  while (at >= 0 && at + 7 <= end) {
    const f = adts(await src.at(at, 7));
    if (!alike(first, f)) {
      at = await findFrame(src, at + 1, end);
      continue;
    }
    if (at + f!.size > end) break;
    sizes.push(f!.size - f!.head);
    addStretch(where, at + f!.head, f!.size - f!.head);
    at += f!.size;
  }
  const length = sizes.length * SAMPLES;
  const bitrate = Math.round((sum(sizes) * 8 * first.rate) / length);
  if (!sizes.length) throw damaged();
  return {
    entry: soundEntry('mp4a', first, esds(0x40, bitrate, first.setup)),
    timescale: first.rate,
    sizes,
    ticks: sizes.map(() => SAMPLES),
    where,
    skip: 0,
    length,
  };
}
