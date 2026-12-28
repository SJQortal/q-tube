// What a song's file holds, as every format is read into: where its sound lies, piece by piece
// ("packets", what a decoder takes at a time), and how long each lasts.
import { joined, type Source } from './bytes.ts';
import type { SongTags } from './tags.ts';

/** Stretches of a file; one after the other they are the sound's packets with nothing in between. */
export interface Stretches {
  at: number[];
  size: number[];
}

/** Sound that goes into an MP4 as it is. */
export interface Packed {
  /** How it is packed, as an MP4 says it (the sample entry). */
  entry: Uint8Array;
  /** Ticks a second. */
  timescale: number;
  /** The bytes and the ticks of each packet. */
  sizes: number[];
  ticks: number[];
  where: Stretches;
  /** Ticks at the start that are not to be heard (what an encoder puts before the song). */
  skip: number;
  /** Ticks to be heard after that. */
  length: number;
}

/** Ogg Vorbis: browsers play it, but not in an MP4. */
export interface Vorbis {
  kind: 'vorbis';
  /** Its three header packets. */
  setup: Uint8Array[];
  rate: number;
  channels: number;
  sizes: number[];
  where: Stretches;
  /** Samples to be heard. */
  length: number;
}

/** A WAV's samples. */
export interface Pcm {
  kind: 'pcm';
  at: number;
  /** Bytes. */
  size: number;
  rate: number;
  channels: number;
  /** Bytes of one sample of one channel. */
  width: number;
  float: boolean;
  /** Samples to be heard. */
  length: number;
}

export interface Song {
  tags: SongTags;
  /** Seconds. */
  duration: number;
  sound: Packed | Vorbis | Pcm;
}

export const isPacked = (s: Song['sound']): s is Packed => 'entry' in s;

/** Adds a stretch, or makes the last one longer when it goes on there. */
export function addStretch(s: Stretches, at: number, size: number): void {
  const last = s.at.length - 1;
  if (last >= 0 && s.at[last] + s.size[last] === at) s.size[last] += size;
  else if (size > 0) {
    s.at.push(at);
    s.size.push(size);
  }
}

export const sum = (list: readonly number[]): number =>
  list.reduce((a, b) => a + b, 0);

/** The packets themselves, one after the other. */
export async function* packetsOf(
  src: Source,
  sound: { sizes: readonly number[]; where: Stretches }
): AsyncGenerator<Uint8Array> {
  const { at, size } = sound.where;
  let i = 0;
  let from = 0;
  for (const all of sound.sizes) {
    const parts: Uint8Array[] = [];
    for (let left = all; left > 0;) {
      const n = Math.min(left, size[i] - from);
      parts.push((await src.at(at[i] + from, n)).subarray(0, n));
      left -= n;
      from += n;
      if (from === size[i]) {
        i++;
        from = 0;
      }
    }
    yield parts.length === 1 ? parts[0] : joined(parts);
  }
}
