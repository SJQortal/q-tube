// The sound of an M4A or MP4, from the tables of its index ("moov"), or of its pieces ("moof") when
// it was made for streaming.
import { phrase } from '../i18n.ts';
import { box, boxAt, boxesIn } from '../mp4Boxes.ts';
import {
  be,
  damaged,
  letters,
  SongError,
  unknownFormat,
  type Source,
} from './bytes.ts';
import { flacEntry, flacInfo } from './flac.ts';
import { soundEntry } from './mp3.ts';
import { addStretch, sum, type Packed, type Stretches } from './sound.ts';
import { itunesTags, type SongTags } from './tags.ts';

/** A bigger index is none: a song of a day has 16 MB, and a cover comes on top. */
const INDEX_MAX = 64 << 20;

const NAMES: Record<string, string> = {
  alac: 'Apple Lossless (ALAC)',
  'ac-3': 'AC-3',
  'ec-3': 'E-AC-3',
};

const isLocked = (type: string) => /^(drms|enca|drmi)$/.test(type);

/** What an "esds" box says the sound is: a number of the MPEG-4 registry. */
function kindIn(esds: Uint8Array): number {
  let at = 4;
  /** Goes into a part of this kind: how long it is comes in 7 bits a byte. */
  const into = (tag: number) => {
    if (esds[at++] !== tag) return false;
    while (esds[at++] & 0x80);
    return true;
  };
  if (!into(3)) return 0;
  const flags = esds[at + 2];
  at += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0);
  if (flags & 0x40) at += 1 + esds[at];
  return into(4) ? esds[at] : 0;
}

/** The sound entry for our own file, from the one that is there. */
function entryOf(stsd: Uint8Array): Uint8Array {
  const [found] = boxesIn(stsd.subarray(8));
  if (!found) throw damaged();
  const [type, body] = found;
  if (isLocked(type))
    throw new SongError(
      phrase('This song is copy-protected, so it would not play for others.')
    );
  if (!['mp4a', 'Opus', 'fLaC'].includes(type))
    throw unknownFormat(NAMES[type] ?? type.trim());
  // QuickTime writes more into it, and puts what the decoder needs one box deeper.
  const version = be(body, 8, 2);
  const more = body.subarray(
    28 + (version === 1 ? 16 : version === 2 ? 36 : 0)
  );
  // The file's comments and pictures can be in there too: they do not go on.
  if (type === 'fLaC') {
    const info = flacInfo(boxAt(more, 'dfLa')?.subarray(8) ?? new Uint8Array());
    if (!info) throw damaged();
    return flacEntry(info);
  }
  if (type === 'Opus') {
    const about = boxAt(more, 'dOps');
    if (!about) throw damaged();
    return soundEntry(
      type,
      { channels: be(body, 16, 2), rate: be(body, 24, 2) },
      box('dOps', about)
    );
  }
  const esds = boxAt(more, 'esds') ?? boxAt(more, 'wave', 'esds');
  const kind = esds && kindIn(esds);
  if (!esds || !kind) throw damaged();
  // AAC, or MP3.
  if (![0x40, 0x66, 0x67, 0x68, 0x69, 0x6b].includes(kind))
    throw unknownFormat(kind === 0xa5 ? 'AC-3' : `mp4a.${kind.toString(16)}`);
  return soundEntry(
    'mp4a',
    { channels: be(body, 16, 2), rate: be(body, 24, 2) },
    box('esds', esds)
  );
}

interface Tables {
  sizes: number[];
  ticks: number[];
  at: number[];
}

/** The packets as the index lists them: their sizes, how long each is, and in which part of the file. */
function fromTables(stbl: Uint8Array, fileSize: number): Tables {
  const table = (name: string) => boxAt(stbl, name) ?? new Uint8Array(12);
  const sizes: number[] = [];
  const all = boxAt(stbl, 'stsz');
  const small = boxAt(stbl, 'stz2');
  if (all) {
    const one = be(all, 4, 4);
    const count = be(all, 8, 4);
    if (one ? one * count > fileSize : 12 + 4 * count > all.length)
      throw damaged();
    for (let i = 0; i < count; i++) sizes.push(one || be(all, 12 + 4 * i, 4));
  } else if (small) {
    const bits = small[7];
    const count = be(small, 8, 4);
    if (![4, 8, 16].includes(bits) || 12 + (bits * count) / 8 > small.length)
      throw damaged();
    for (let i = 0; i < count; i++) {
      const b = small[12 + (i >> 1)];
      sizes.push(
        bits === 4
          ? i & 1
            ? b & 15
            : b >> 4
          : be(small, 12 + (bits / 8) * i, bits / 8)
      );
    }
  }
  const ticks: number[] = [];
  const stts = table('stts');
  for (let i = 0; i < be(stts, 4, 4) && 16 + 8 * i <= stts.length; i++) {
    const long = be(stts, 12 + 8 * i, 4);
    for (
      let n = be(stts, 8 + 8 * i, 4);
      n > 0 && ticks.length < sizes.length;
      n--
    )
      ticks.push(long);
  }
  // Where each group of packets begins, and how many are in one.
  const wide = boxAt(stbl, 'co64');
  const places = wide ?? table('stco');
  const width = wide ? 8 : 4;
  const stsc = table('stsc');
  const at: number[] = [];
  let run = -1;
  for (let group = 0; at.length < sizes.length; group++) {
    if (8 + width * (group + 1) > places.length) throw damaged();
    while (
      20 + 12 * (run + 1) <= stsc.length &&
      be(stsc, 8 + 12 * (run + 1), 4) <= group + 1
    )
      run++;
    let place = wide
      ? be(places, 10 + 8 * group, 6)
      : be(places, 8 + 4 * group, 4);
    const count = run < 0 ? 0 : be(stsc, 12 + 12 * run, 4);
    if (!count) throw damaged();
    for (let n = 0; n < count && at.length < sizes.length; n++) {
      at.push(place);
      place += sizes[at.length - 1];
    }
  }
  if (ticks.length < sizes.length) throw damaged();
  return { sizes, ticks, at };
}

/** The packets that one piece of a file for streaming adds. */
function addPiece(
  t: Tables,
  moof: Uint8Array,
  start: number,
  id: number,
  usual: { ticks: number; size: number }
): void {
  for (const [type, traf] of boxesIn(moof)) {
    const tfhd = type === 'traf' ? boxAt(traf, 'tfhd') : null;
    if (!tfhd || be(tfhd, 4, 4) !== id) continue;
    const has = be(tfhd, 1, 3);
    let p = 8;
    const next = (flag: number, size: number) => {
      if (!(has & flag)) return null;
      p += size;
      return be(tfhd, p - Math.min(6, size), Math.min(6, size));
    };
    const base = next(1, 8) ?? start;
    next(2, 4);
    const ticks = next(8, 4) ?? usual.ticks;
    const size = next(16, 4) ?? usual.size;
    let place = base;
    for (const [kind, trun] of boxesIn(traf)) {
      if (kind !== 'trun') continue;
      const flags = be(trun, 1, 3);
      const count = be(trun, 4, 4);
      let q = 8;
      const number = () => be(trun, (q += 4) - 4, 4);
      // It can lie before the start: a number with a sign.
      if (flags & 1) place = base + (number() | 0);
      if (flags & 4) q += 4;
      const step = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length;
      if (q + 4 * step * count > trun.length || (!step && count > 1 << 16))
        throw damaged();
      for (let i = 0; i < count; i++) {
        t.ticks.push(flags & 0x100 ? number() : ticks);
        t.sizes.push(flags & 0x200 ? number() : size);
        if (flags & 0x400) q += 4;
        if (flags & 0x800) q += 4;
        t.at.push(place);
        place += t.sizes[t.sizes.length - 1];
      }
    }
  }
}

/** What of the sound is to be heard: from which tick on, and how many (null: to its end). */
function heardIn(elst: Uint8Array | null, perMovieTick: number) {
  const wide = elst?.[0] === 1;
  const step = wide ? 20 : 12;
  const parts: { from: number; long: number }[] = [];
  for (
    let i = 0;
    elst && i < be(elst, 4, 4) && 8 + step * (i + 1) <= elst.length;
    i++
  ) {
    const at = 8 + step * i;
    const place = wide ? at + 8 : at + 4;
    // -1: nothing is to be heard for a while. A song begins at once.
    if (elst[place] & 0x80) continue;
    parts.push({
      from: be(elst, wide ? place + 2 : place, wide ? 6 : 4),
      long: Math.round(
        be(elst, wide ? at + 2 : at, wide ? 6 : 4) * perMovieTick
      ),
    });
  }
  return {
    skip: parts[0]?.from ?? 0,
    length: parts.length === 1 ? parts[0].long : 0,
  };
}

export async function readM4a(
  src: Source
): Promise<{ sound: Packed; tags: SongTags }> {
  let moov: Uint8Array | null = null;
  const pieces: { at: number; size: number }[] = [];
  for (let at = 0; at + 8 <= src.size;) {
    const b = await src.at(at, 16);
    const type = letters(b, 4, 4);
    let size = be(b, 0, 4);
    if (size === 1) size = be(b, 10, 6);
    else if (size === 0) size = src.size - at;
    if (size < 8) break;
    if (type === 'moov' && !moov) {
      moov = size <= INDEX_MAX ? await src.exactly(at + 8, size - 8) : null;
      if (!moov) throw damaged();
    } else if (type === 'moof' && size <= INDEX_MAX) pieces.push({ at, size });
    at += size;
  }
  if (!moov) throw damaged();

  let trak: Uint8Array | null = null;
  for (const [type, body] of boxesIn(moov))
    if (
      type === 'trak' &&
      !trak &&
      letters(boxAt(body, 'mdia', 'hdlr') ?? new Uint8Array(12), 8, 4) ===
        'soun'
    )
      trak = body;
  const stbl = trak && boxAt(trak, 'mdia', 'minf', 'stbl');
  const stsd = stbl && boxAt(stbl, 'stsd');
  const mdhd = trak && boxAt(trak, 'mdia', 'mdhd');
  const tkhd = trak && boxAt(trak, 'tkhd');
  if (!trak || !stsd || !mdhd || !tkhd)
    throw new SongError(phrase('There is no sound in this file.'));
  const entry = entryOf(stsd);
  const timescale = be(mdhd, mdhd[0] === 1 ? 20 : 12, 4);
  const mvhd = boxAt(moov, 'mvhd');
  const movieScale = mvhd ? be(mvhd, mvhd[0] === 1 ? 20 : 12, 4) : 0;
  if (!timescale) throw damaged();

  const t = fromTables(stbl, src.size);
  if (pieces.length) {
    const id = be(tkhd, tkhd[0] === 1 ? 20 : 12, 4);
    let usual = { ticks: 0, size: 0 };
    for (const [type, trex] of boxesIn(boxAt(moov, 'mvex') ?? new Uint8Array()))
      if (type === 'trex' && be(trex, 4, 4) === id)
        usual = { ticks: be(trex, 12, 4), size: be(trex, 16, 4) };
    for (const p of pieces)
      addPiece(
        t,
        (await src.exactly(p.at + 8, p.size - 8)) ?? new Uint8Array(),
        p.at,
        id,
        usual
      );
  }
  // Cut off: up to the last packet that is here.
  const cut = t.at.findIndex((at, i) => at + t.sizes[i] > src.size);
  const n = cut < 0 ? t.sizes.length : cut;
  const [sizes, ticks] = [t.sizes.slice(0, n), t.ticks.slice(0, n)];
  const all = sum(ticks);
  if (!all) throw damaged();
  const where: Stretches = { at: [], size: [] };
  sizes.forEach((size, i) => addStretch(where, t.at[i], size));
  const heard = heardIn(
    boxAt(trak, 'edts', 'elst'),
    movieScale ? timescale / movieScale : 0
  );
  const skip = heard.skip < all ? heard.skip : 0;
  return {
    sound: {
      entry,
      timescale,
      sizes,
      ticks,
      where,
      skip,
      length: heard.length ? Math.min(heard.length, all - skip) : all - skip,
    },
    tags: itunesTags(moov),
  };
}
