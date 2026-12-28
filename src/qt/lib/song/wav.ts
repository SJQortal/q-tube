// The samples of a WAV file, and how they become numbers from -1 to 1.
import { damaged, le, letters, unknownFormat, type Source } from './bytes.ts';
import type { Pcm } from './sound.ts';
import {
  eitherTags,
  noTags,
  readId3,
  TAGS_MAX,
  tidy,
  type SongTags,
} from './tags.ts';

export const isWav = (b: Uint8Array) =>
  /^(RIFF|RF64)$/.test(letters(b, 0, 4)) && letters(b, 8, 4) === 'WAVE';

/** The texts a WAV can have beside its sound. */
function infoTags(b: Uint8Array): SongTags {
  const tags = noTags();
  for (let at = 4; at + 8 <= b.length;) {
    const size = le(b, at + 4, 4);
    const text = tidy(
      new TextDecoder().decode(b.subarray(at + 8, at + 8 + size)).split('\0')[0]
    );
    const name = letters(b, at, 4);
    if (name === 'INAM') tags.title = text;
    if (name === 'IART') tags.artist = text;
    if (name === 'IPRD') tags.album = text;
    at += 8 + size + (size & 1);
  }
  return tags;
}

export async function readWav(
  src: Source
): Promise<{ sound: Pcm; tags: SongTags }> {
  let tags = noTags();
  let format: Uint8Array | null = null;
  let data: { at: number; size: number } | null = null;
  let big = 0;
  for (let at = 12; at + 8 <= src.size;) {
    const b = await src.at(at, 8);
    // Room that a recorder had set aside and did not need.
    if (data && !b[0]) break;
    const name = letters(b, 0, 4);
    let size = le(b, 4, 4);
    at += 8;
    const body = async () =>
      size <= TAGS_MAX ? await src.exactly(at, size) : null;
    if (name === 'ds64') big = le((await src.at(at, 24)).subarray(8), 0, 6);
    else if (name === 'fmt ') format = await body();
    else if (name === 'data' && !data) {
      if (size === 0xffffffff && big) size = big;
      // Written while it was recorded: it goes on to the end of the file.
      if (!size || at + size > src.size) size = src.size - at;
      data = { at, size };
    } else if (name === 'LIST') {
      const list = await body();
      if (list && letters(list, 0, 4) === 'INFO')
        tags = eitherTags(tags, infoTags(list));
    } else if (/^id3 $/i.test(name)) {
      tags = eitherTags(readId3((await body()) ?? new Uint8Array(10)), tags);
    }
    at += size + (size & 1);
  }
  if (!format || format.length < 16 || !data) throw damaged();
  let kind = le(format, 0, 2);
  // The real one is further back.
  if (kind === 0xfffe && format.length >= 26) kind = le(format, 24, 2);
  const channels = le(format, 2, 2);
  const rate = le(format, 4, 4);
  const width = le(format, 12, 2) / channels;
  const float = kind === 3;
  if (kind !== 1 && !float)
    throw unknownFormat(
      `WAV (${kind === 6 ? 'A-law' : kind === 7 ? 'µ-law' : `0x${kind.toString(16)}`})`
    );
  if (
    !channels ||
    channels > 8 ||
    rate < 1000 ||
    rate > 768000 ||
    !(float ? [4, 8] : [1, 2, 3, 4]).includes(width)
  )
    throw damaged();
  const length = Math.floor(data.size / (width * channels));
  if (!length) throw damaged();
  return {
    sound: {
      kind: 'pcm',
      at: data.at,
      size: length * width * channels,
      rate,
      channels,
      width,
      float,
      length,
    },
    tags,
  };
}

/** One channel's samples out of a stretch of the file. */
export function pcmChannel(
  b: Uint8Array,
  s: Pcm,
  channel: number
): Float32Array<ArrayBuffer> {
  const { width, channels } = s;
  const step = width * channels;
  const n = Math.floor(b.length / step);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = new Float32Array(n);
  let at = channel * width;
  // A loop for each kind: this runs for every sample of an hour.
  if (s.float && width === 4)
    for (let i = 0; i < n; i++, at += step) out[i] = dv.getFloat32(at, true);
  else if (s.float)
    for (let i = 0; i < n; i++, at += step) out[i] = dv.getFloat64(at, true);
  else if (width === 1)
    for (let i = 0; i < n; i++, at += step) out[i] = (b[at] - 128) / 128;
  else if (width === 2)
    for (let i = 0; i < n; i++, at += step)
      out[i] = dv.getInt16(at, true) / 32768;
  else if (width === 3)
    for (let i = 0; i < n; i++, at += step)
      out[i] = ((dv.getInt8(at + 2) << 16) | dv.getUint16(at, true)) / 8388608;
  else
    for (let i = 0; i < n; i++, at += step)
      out[i] = dv.getInt32(at, true) / 2147483648;
  return out;
}
