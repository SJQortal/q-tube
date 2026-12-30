// A song and one picture as an MP4: the index first, then two seconds of picture and two of sound by
// turns, so it plays while it still comes in. The sound's packets go in as they are.
import {
  box,
  full,
  tagBox,
  UNITY,
  W,
  written,
  type SoundTags,
} from '../mp4Boxes.ts';
import { rest } from './bytes.ts';
import { sum, type Packed } from './sound.ts';
import { STILL_HEIGHT, STILL_WIDTH, type Still } from './still.ts';

/**
 * Seconds from one whole picture to the next, at most. A jump lands on one: the player reads the
 * sound from there on, and goes through the frames after it. The picture itself is 10 to 100 KB
 * each time.
 */
export const KEY_EVERY = 30;
/** Bytes of sound from one to the next, at most: seconds of a FLAC are as big as minutes of an MP3. */
const KEY_BYTES = 1 << 20;
/** Seconds of picture before it is the sound's turn. There is a frame a second. */
export const TURN = 2;

/** Part of the new file: bytes of our own, or a stretch of the song's file. */
export type Piece = Uint8Array | { at: number; size: number };

/** [how many, of what] for a row of numbers. */
function runs(list: readonly number[]): number[] {
  const out: number[] = [];
  for (const x of list) {
    if (out.length && out[out.length - 1] === x) out[out.length - 2]++;
    else out.push(1, x);
  }
  return out;
}

interface Track {
  id: number;
  entry: Uint8Array;
  sizes: number[];
  ticks: number[];
  /** Packets in each group that lies in one piece. */
  groups: number[];
  /** Which of them can be begun with (from 1), when not all. */
  keys?: number[];
  /** What is not to be heard at its start. */
  skip: number;
  sound: boolean;
}

const table = (type: string, list: readonly number[], each = 1) =>
  full(type, 0, 0, (w) => {
    w.u32(list.length / each);
    w.u32s(list);
  });

function trak(
  t: Track,
  timescale: number,
  length: number,
  places: number[]
): Uint8Array {
  // Longer than 32 bits hold: a day at 96000 a second.
  const media = sum(t.ticks);
  const wide = Math.max(media, length) > 0xffffffff ? 1 : 0;
  const long = (w: W, n: number) => (wide ? w.u64(n) : w.u32(n));
  const tkhd = full('tkhd', wide, 3, (w) => {
    long(w, 0);
    long(w, 0);
    w.u32(t.id);
    w.u32(0);
    long(w, length);
    w.zeros(8);
    w.u16(0);
    w.u16(0);
    w.u16(t.sound ? 0x100 : 0);
    w.u16(0);
    w.u32s(UNITY);
    w.u32(t.sound ? 0 : STILL_WIDTH * 65536);
    w.u32(t.sound ? 0 : STILL_HEIGHT * 65536);
  });
  // Says which part of the packets is the song.
  const edits =
    t.skip || media !== length
      ? [
          box(
            'edts',
            full('elst', wide, 0, (w) => {
              w.u32(1);
              long(w, length);
              long(w, t.skip);
              w.u32(0x10000);
            })
          ),
        ]
      : [];
  const mdhd = full('mdhd', wide, 0, (w) => {
    long(w, 0);
    long(w, 0);
    w.u32(timescale);
    long(w, media);
    w.u16(0x55c4); // no language
    w.u16(0);
  });
  const hdlr = full('hdlr', 0, 0, (w) => {
    w.u32(0);
    w.str(t.sound ? 'soun' : 'vide');
    w.zeros(12);
    w.str(t.sound ? 'SoundHandler\0' : 'VideoHandler\0');
  });
  const head = t.sound
    ? full('smhd', 0, 0, (w) => w.zeros(4))
    : full('vmhd', 0, 1, (w) => w.zeros(8));
  const dinf = box(
    'dinf',
    full('dref', 0, 0, (w) => {
      w.u32(1);
      w.bytes(full('url ', 0, 1, () => undefined));
    })
  );
  // From which group on there are how many packets in one.
  const groups: number[] = [];
  t.groups.forEach((n, i) => {
    if (n !== t.groups[i - 1]) groups.push(i + 1, n, 1);
  });
  const stbl = box(
    'stbl',
    full('stsd', 0, 0, (w) => {
      w.u32(1);
      w.bytes(t.entry);
    }),
    table('stts', runs(t.ticks), 2),
    ...(t.keys ? [table('stss', t.keys)] : []),
    table('stsc', groups, 3),
    full('stsz', 0, 0, (w) => {
      w.u32(0);
      w.u32(t.sizes.length);
      w.u32s(t.sizes);
    }),
    table('stco', places)
  );
  return box(
    'trak',
    tkhd,
    ...edits,
    box('mdia', mdhd, hdlr, box('minf', head, dinf, stbl))
  );
}

/** Seconds that an encoder's silence at the start takes at most. What is longer was cut away. */
const SILENCE = 0.2;

/**
 * Ticks at the start that players are told to leave out. An encoder's silence stays: Chrome leaves
 * out too much with it (twice as much, or the packet behind it as well), and a song that begins with
 * a beat loses it.
 */
function leftOut({ ticks, timescale, skip }: Packed): number {
  let out = 0;
  if (skip > SILENCE * timescale)
    for (let i = 0; i < ticks.length && out + ticks[i] <= skip; i++)
      out += ticks[i];
  return out;
}

/** The whole file, piece by piece, for this song and picture. */
export function songMp4(song: Packed, still: Still, tags: SoundTags): Piece[] {
  const { timescale } = song;
  const skip = leftOut(song);
  const length = song.length + song.skip - skip;
  const seconds = Math.ceil(length / timescale);
  const video: Track = {
    id: 1,
    entry: still.entry,
    sizes: [],
    // The last one is as long as what is left of the song.
    ticks: Array.from({ length: seconds }, (_, i) =>
      Math.min(timescale, length - i * timescale)
    ),
    groups: [],
    keys: [],
    skip: 0,
    sound: false,
  };
  const audio: Track = {
    id: 2,
    entry: song.entry,
    sizes: song.sizes,
    ticks: song.ticks,
    groups: [],
    skip,
    sound: true,
  };

  const body: Piece[] = [];
  /** Where in the body each group begins. */
  const at: { video: number[]; audio: number[] } = { video: [], audio: [] };
  let size = 0;
  const every = Math.min(
    KEY_EVERY,
    Math.max(TURN, Math.floor((KEY_BYTES * seconds) / sum(song.sizes)))
  );
  const same = Array.from({ length: Math.min(every, seconds) }, (_, i) =>
    i ? still.same(i) : still.key
  );

  let packet = 0;
  let time = -skip;
  /** Where the next packet is in the song's file. */
  let stretch = 0;
  let from = 0;
  for (let s = 0; s < seconds; s += TURN) {
    const next = Math.min(s + TURN, seconds);
    video.groups.push(next - s);
    at.video.push(size);
    for (let i = s; i < next; i++) {
      const frame = same[i % every];
      if (i % every === 0) video.keys!.push(i + 1);
      video.sizes.push(frame.length);
      body.push(frame);
      size += frame.length;
    }

    let count = 0;
    let bytes = 0;
    for (
      ;
      packet < song.sizes.length &&
      (time < next * timescale || next === seconds);
      packet++, count++
    ) {
      bytes += song.sizes[packet];
      time += song.ticks[packet];
    }
    if (!count) continue;
    audio.groups.push(count);
    at.audio.push(size);
    size += bytes;
    while (bytes > 0) {
      const n = Math.min(bytes, song.where.size[stretch] - from);
      body.push({ at: song.where.at[stretch] + from, size: n });
      bytes -= n;
      from += n;
      if (from === song.where.size[stretch]) {
        stretch++;
        from = 0;
      }
    }
  }

  const ftyp = box(
    'ftyp',
    written((w) => {
      w.str('isom');
      w.u32(0x200);
      for (const b of ['isom', 'iso2', 'avc1', 'mp41']) w.str(b);
    })
  );
  const udta = tagBox(tags);
  const index = (start: number) => {
    const wide = length > 0xffffffff ? 1 : 0;
    const mvhd = full('mvhd', wide, 0, (w) => {
      w.zeros(wide ? 16 : 8);
      w.u32(timescale);
      if (wide) w.u64(length);
      else w.u32(length);
      w.u32(0x10000);
      w.u16(0x100);
      w.zeros(10);
      w.u32s(UNITY);
      w.zeros(24);
      w.u32(3);
    });
    const places = (list: number[]) => list.map((x) => start + x);
    return box(
      'moov',
      mvhd,
      trak(video, timescale, length, places(at.video)),
      trak(audio, timescale, length, places(at.audio)),
      ...(udta ? [udta] : [])
    );
  };
  const start = ftyp.length + index(0).length + 8;
  return [
    ftyp,
    index(start),
    written((w) => {
      w.u32(8 + size);
      w.str('mdat');
    }),
    ...body,
  ];
}

/** Below this many bytes on average, stretches of the song's file are copied rather than pointed at. */
const COPY_BELOW = 4096;
/** Copied ones are handed to the browser this much at a time: it keeps them on the disk. */
const BATCH = 8 << 20;
/** Cutting a stretch out of a file takes a browser a third of a millisecond: so many, then a rest. */
const CUTS = 40;

/**
 * The pieces as parts of a Blob. Stretches of the song's file stay in it: the new file only points
 * at them, so a song of hours takes no memory. The page goes on meanwhile; `onPart` hears how much
 * is done, and stops it by throwing.
 */
export async function partsOf(
  pieces: readonly Piece[],
  file: Blob,
  read: (at: number, size: number) => Promise<Uint8Array>,
  onPart?: (done: number) => void
): Promise<BlobPart[]> {
  const theirs = pieces.flatMap((p) =>
    p instanceof Uint8Array ? [] : [p.size]
  );
  const copied = sum(theirs) / theirs.length < COPY_BELOW;
  const out: Blob[] = [];
  let batch: BlobPart[] = [];
  let size = 0;
  for (const [i, p] of pieces.entries()) {
    if (p instanceof Uint8Array) batch.push(p as BlobPart);
    else if (copied) batch.push((await read(p.at, p.size)) as BlobPart);
    else batch.push(file.slice(p.at, p.at + p.size));
    size += copied ? (p instanceof Uint8Array ? p.length : p.size) : 1;
    if (size < (copied ? BATCH : CUTS)) continue;
    out.push(new Blob(batch));
    [batch, size] = [[], 0];
    if (!copied) await rest();
    onPart?.(i / pieces.length);
  }
  return [...out, ...batch];
}
