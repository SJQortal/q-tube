// Ogg files: Opus, FLAC and Vorbis in "pages" of a second or so. A packet of sound can go on in the
// next page.
import { box, written } from '../mp4Boxes.ts';
import { damaged, joined, le, letters, type Source } from './bytes.ts';
import { flacEntry, flacFrame, flacInfo, type Info } from './flac.ts';
import { soundEntry } from './mp3.ts';
import {
  addStretch,
  sum,
  type Packed,
  type Stretches,
  type Vorbis,
} from './sound.ts';
import {
  noTags,
  TAGS_MAX,
  vorbisComments,
  vorbisTags,
  type SongTags,
} from './tags.ts';

interface Page {
  serial: number;
  /** The first page of a stream. */
  first: boolean;
  /** It begins with the rest of a packet. */
  goesOn: boolean;
  /** The samples up to the last packet that ends here, -1 when none does. */
  granule: number;
  /** The pieces of packets in it, up to 255 bytes each: a shorter one is the end of its packet. */
  pieces: Uint8Array;
  body: number;
}

async function* pages(src: Source): AsyncGenerator<Page> {
  let at = 0;
  while (at + 27 <= src.size) {
    const b = await src.at(at, 27 + 255);
    if (letters(b, 0, 4) !== 'OggS') {
      // Damaged: go on at the next page.
      const next = b.indexOf(0x4f, 1);
      at += next < 0 ? b.length : next;
      continue;
    }
    const pieces = b.slice(27, 27 + b[26]);
    const body = at + 27 + b[26];
    const end = body + pieces.reduce((a, n) => a + n, 0);
    if (end > src.size) return;
    yield {
      serial: le(b, 14, 4),
      first: Boolean(b[5] & 2),
      goesOn: Boolean(b[5] & 1),
      granule: b[13] & 0x80 ? -1 : le(b, 6, 8),
      pieces,
      body,
    };
    at = end;
  }
}

// ---------------------------------------------------------------- Opus

/** Samples of the frames of a packet by its first byte: 120 to 2880, at 48000 a second. */
const opusFrame = (toc: number): number => {
  const c = toc >> 3;
  if (c >= 16) return 120 << (c & 3);
  if (c >= 12) return c & 1 ? 960 : 480;
  return (c & 3) === 3 ? 2880 : 480 << (c & 3);
};

/** Samples of a packet, 0 when it is none. */
export function opusSamples(b: Uint8Array): number {
  if (!b.length) return 0;
  const how = b[0] & 3;
  const n = how === 0 ? 1 : how < 3 ? 2 : (b[1] ?? 0) & 63;
  const samples = n * opusFrame(b[0]);
  return samples <= 5760 ? samples : 0;
}

/** Opus in an MP4, from the head that Ogg, WebM and the browser's encoder have. */
export function opusEntry(
  head: Uint8Array
): { entry: Uint8Array; skip: number } | null {
  if (letters(head, 0, 8) !== 'OpusHead' || head.length < 19 || !head[9])
    return null;
  const skip = le(head, 10, 2);
  const family = head[18];
  if (family && head.length < 21 + head[9]) return null;
  return {
    entry: soundEntry(
      'Opus',
      { channels: head[9], rate: 48000 },
      box(
        'dOps',
        written((w) => {
          w.u8(0);
          w.u8(head[9]);
          w.u16(skip);
          w.u32(le(head, 12, 4));
          w.u16(le(head, 16, 2));
          w.u8(family);
          if (family) w.bytes(head.slice(19, 21 + head[9]));
        })
      )
    ),
    skip,
  };
}

/** The other way round: the head of an Ogg file, from the body of a "dOps" box. */
export function opusHead(dOps: Uint8Array): Uint8Array<ArrayBuffer> {
  const b = dOps;
  return joined([
    new TextEncoder().encode('OpusHead'),
    Uint8Array.of(1, b[1], b[3], b[2], b[7], b[6], b[5], b[4], b[9], b[8]),
    b.subarray(10),
  ]);
}

// ---------------------------------------------------------------- the file

type Kind = 'opus' | 'vorbis' | 'flac';

function kindOf(head: Uint8Array): Kind | null {
  if (letters(head, 0, 8) === 'OpusHead') return 'opus';
  if (letters(head, 0, 7) === '\x01vorbis') return 'vorbis';
  if (letters(head, 0, 5) === '\x7fFLAC') return 'flac';
  return null;
}

/** The sound of an Ogg file; null when it has none that is known here. */
export async function readOgg(
  src: Source
): Promise<{ sound: Packed | Vorbis; tags: SongTags } | null> {
  let kind: Kind | null = null;
  let serial = -1;
  /** The packets before the sound. */
  let heads: Uint8Array[] = [];
  let tags = noTags();
  let info: Info | null = null;
  const sizes: number[] = [];
  const ticks: number[] = [];
  const where: Stretches = { at: [], size: [] };
  /** What the pages say about the samples: of the first, the second and the last one with sound. */
  const said: number[] = [];
  /** Samples of the packets on the first page with sound. */
  let onFirst = 0;
  let songs = 0;
  /** The packet that goes on in the next page. */
  let open: Stretches | null = null;

  const readHead = async (packet: Stretches) => {
    if (sum(packet.size) > TAGS_MAX) throw damaged();
    const parts: Uint8Array[] = [];
    for (let i = 0; i < packet.at.length; i++)
      parts.push(
        (await src.exactly(packet.at[i], packet.size[i])) ?? new Uint8Array()
      );
    const b = joined(parts);
    heads.push(b);
    if (kind === 'opus' && heads.length === 2 && !songs)
      tags = vorbisTags(b.subarray(8));
    if (kind === 'vorbis' && heads.length === 2)
      tags = vorbisTags(b.subarray(7));
    if (kind === 'flac' && (b[0] & 127) === 4) tags = vorbisTags(b.subarray(4));
  };

  for await (const page of pages(src)) {
    if (page.first) {
      const head = await src.exactly(page.body, page.pieces[0] ?? 0);
      const is = head && kindOf(head);
      if (!is || (kind && !sizes.length)) continue;
      // Another song behind the first, as in a recording of the radio. Only Opus can go on in the
      // same file.
      if (kind) {
        if (
          kind !== 'opus' ||
          is !== 'opus' ||
          head[9] !== heads[0][9] ||
          head[18] !== heads[0][18]
        )
          throw damaged();
        songs++;
      }
      [kind, serial, heads, open] = [is, page.serial, [], null];
      if (is === 'flac') info = flacInfo(head.subarray(17));
    }
    if (!kind || page.serial !== serial) continue;
    // The rest of a packet whose beginning is missing.
    let lost = page.goesOn && !open;
    if (!page.goesOn) open = null;
    const before = sizes.length;
    let at = page.body;
    let size = 0;
    for (let i = 0; i < page.pieces.length; i++) {
      size += page.pieces[i];
      const ends = page.pieces[i] < 255;
      if (!ends && i < page.pieces.length - 1) continue;
      if (!lost) {
        open ??= { at: [], size: [] };
        open.at.push(at);
        open.size.push(size);
      }
      at += size;
      size = 0;
      if (!ends) continue;
      const packet = open;
      open = null;
      lost = false;
      if (!packet) continue;
      const begin: Uint8Array = (await src.at(packet.at[0], 16)).subarray(
        0,
        packet.size[0]
      );
      const isHead =
        kind === 'opus'
          ? heads.length < 2
          : kind === 'vorbis'
            ? heads.length < 3
            : begin[0] !== 0xff;
      if (isHead) {
        await readHead(packet);
        continue;
      }
      const samples =
        kind === 'opus'
          ? opusSamples(begin)
          : kind === 'flac'
            ? (flacFrame(begin)?.samples ?? 0)
            : 1;
      if (!samples) continue;
      sizes.push(sum(packet.size));
      ticks.push(samples);
      packet.at.forEach((x, k) => addStretch(where, x, packet.size[k]));
    }
    if (page.granule >= 0 && sizes.length > before) {
      if (!said.length) onFirst = sum(ticks);
      if (said.length > 2) said.pop();
      said.push(page.granule);
    }
  }
  if (!kind) return null;
  if (!sizes.length) throw damaged();
  const last = said[said.length - 1] ?? 0;

  if (kind === 'vorbis') {
    const [setup, rate, channels] = [heads, le(heads[0], 12, 4), heads[0][11]];
    // One cut out of a longer stream counts from the beginning of that.
    const page = said.length > 2 ? said[1] - said[0] : 0;
    const start = page && said[0] > 2 * page ? said[0] - page : 0;
    if (!rate || !channels || last <= start) throw damaged();
    return {
      sound: {
        kind,
        setup,
        rate,
        channels,
        sizes,
        where,
        length: last - start,
      },
      tags,
    };
  }
  const all = sum(ticks);
  const made =
    kind === 'opus'
      ? opusEntry(heads[0])
      : info && { entry: flacEntry(info), skip: 0 };
  if (!made || all <= made.skip) throw damaged();
  const start = Math.max(0, (said[0] ?? 0) - onFirst);
  // The last page says where the song ends within its last packet.
  const heard = songs ? 0 : last - start - made.skip;
  return {
    sound: {
      entry: made.entry,
      timescale: kind === 'opus' ? 48000 : info!.rate,
      sizes,
      ticks,
      where,
      skip: made.skip,
      length: heard > 0 ? Math.min(heard, all - made.skip) : all - made.skip,
    },
    tags,
  };
}

/** Packets of Opus as an Ogg file. The tags are Vorbis comments. */
export function writeOgg(
  head: Uint8Array,
  packets: readonly Uint8Array[],
  length: number,
  comments: readonly string[]
): Uint8Array<ArrayBuffer>[] {
  const out: Uint8Array<ArrayBuffer>[] = [];
  let count = 0;
  const page = (
    list: readonly Uint8Array[],
    granule: number,
    flags: number
  ) => {
    const pieces = list.flatMap((p) => [
      ...new Array<number>(Math.floor(p.length / 255)).fill(255),
      p.length % 255,
    ]);
    const b = joined([new Uint8Array(27), Uint8Array.from(pieces), ...list]);
    const dv = new DataView(b.buffer);
    b.set(new TextEncoder().encode('OggS'));
    b[5] = flags;
    dv.setUint32(6, granule % 2 ** 32, true);
    dv.setUint32(10, Math.floor(granule / 2 ** 32), true);
    dv.setUint32(14, 1, true);
    dv.setUint32(18, count++, true);
    b[26] = pieces.length;
    dv.setUint32(22, crc32(b), true);
    out.push(b);
  };
  page([head], 0, 2);
  page(
    [joined([new TextEncoder().encode('OpusTags'), vorbisComments(comments)])],
    0,
    0
  );
  const skip = le(head, 10, 2);
  let samples = 0;
  let list: Uint8Array[] = [];
  let pieces = 0;
  packets.forEach((p, i) => {
    const more = Math.floor(p.length / 255) + 1;
    // A page of a second at most, with room for all of a packet.
    if (list.length && (pieces + more > 255 || list.length === 50)) {
      page(list, samples, 0);
      list = [];
      pieces = 0;
    }
    list.push(p);
    pieces += more;
    samples += opusSamples(p);
    if (i === packets.length - 1)
      page(list, Math.min(samples, skip + length), 4);
  });
  return out;
}

const CRC32 = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i << 24;
  for (let k = 0; k < 8; k++) c = (c << 1) ^ (c < 0 ? 0x04c11db7 : 0);
  return c;
});
const crc32 = (b: Uint8Array) =>
  b.reduce((c, x) => (c << 8) ^ CRC32[(c >>> 24) ^ x], 0) >>> 0;
