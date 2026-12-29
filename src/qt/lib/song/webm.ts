// The sound of a WebM (or .mka): Opus, which goes into an MP4 as it is, and Vorbis.
import { phrase } from '../i18n.ts';
import { be, damaged, SongError, unknownFormat, type Source } from './bytes.ts';
import { opusEntry, opusSamples } from './ogg.ts';
import {
  addStretch,
  sum,
  type Packed,
  type Stretches,
  type Vorbis,
} from './sound.ts';
import {
  coverOf,
  eitherTags,
  noTags,
  TAGS_MAX,
  tidy,
  type SongTags,
} from './tags.ts';

const ID = {
  ebml: 0x1a45dfa3,
  segment: 0x18538067,
  info: 0x1549a966,
  tracks: 0x1654ae6b,
  cluster: 0x1f43b675,
  group: 0xa0,
  simpleBlock: 0xa3,
  block: 0xa1,
  padding: 0x75a2,
  tags: 0x1254c367,
  files: 0x1941a469,
};

interface Element {
  id: number;
  /** Where what is in it begins, and how long that is: null while it was recorded and never told. */
  at: number;
  size: number | null;
}

function element(b: Uint8Array, at: number): Element | null {
  const first = b[at];
  let n = 1;
  while (n <= 4 && !(first & (0x80 >> (n - 1)))) n++;
  if (n > 4 || at + n >= b.length) return null;
  const id = be(b, at, n);
  at += n;
  let m = 1;
  while (m <= 8 && !(b[at] & (0x80 >> (m - 1)))) m++;
  if (m > 8 || at + m > b.length) return null;
  const open = 2 ** (7 * m) - 1;
  // Six bytes are more than any file has.
  const size = (b[at] & (0xff >> m)) * 256 ** (m - 1) + be(b, at + 1, m - 1);
  return { id, at: at + m, size: size >= open ? null : size };
}

/** What is in an element: [id, body]. */
function* inside(b: Uint8Array): Generator<[number, Uint8Array]> {
  for (let at = 0; at < b.length;) {
    const e = element(b, at);
    if (!e || e.size === null || e.at + e.size > b.length) return;
    yield [e.id, b.subarray(e.at, e.at + e.size)];
    at = e.at + e.size;
  }
}
const child = (b: Uint8Array, id: number) => {
  for (const [i, body] of inside(b)) if (i === id) return body;
  return null;
};
const whole = (b: Uint8Array | null) => (b ? be(b, 0, b.length) : 0);
const float = (b: Uint8Array | null) => {
  const dv = b && new DataView(b.buffer, b.byteOffset, b.byteLength);
  return dv?.byteLength === 8
    ? dv.getFloat64(0)
    : dv?.byteLength === 4
      ? dv.getFloat32(0)
      : 0;
};
const text = (b: Uint8Array | null) =>
  b ? tidy(new TextDecoder().decode(b)) : null;

interface Track {
  no: number;
  codec: string;
  setup: Uint8Array;
  rate: number;
  channels: number;
}

/** The first track with sound. */
function soundTrack(tracks: Uint8Array): Track {
  for (const [id, t] of inside(tracks)) {
    if (id !== 0xae || whole(child(t, 0x83)) !== 2) continue;
    // Packed or locked a second time.
    if (child(t, 0x6d80)) throw damaged();
    const audio = child(t, 0xe1) ?? new Uint8Array();
    return {
      no: whole(child(t, 0xd7)),
      codec: text(child(t, 0x86)) ?? '',
      setup: child(t, 0x63a2) ?? new Uint8Array(),
      rate: float(child(audio, 0xb5)),
      channels: whole(child(audio, 0x9f)) || 1,
    };
  }
  throw new SongError(phrase('There is no sound in this file.'));
}

/** Vorbis' three header packets, which are kept in one: how long the first two are comes first. */
function vorbisSetup(b: Uint8Array): Uint8Array[] {
  let at = 1;
  const long = () => {
    let n = 0;
    while (b[at] === 255) n += b[at++];
    return n + (b[at++] ?? 0);
  };
  const [one, two] = [long(), long()];
  if (b[0] !== 2 || at + one + two >= b.length) throw damaged();
  return [
    b.slice(at, at + one),
    b.slice(at + one, at + one + two),
    b.slice(at + one + two),
  ];
}

function tagsIn(b: Uint8Array): SongTags {
  const out: Record<string, string | null> = {};
  for (const [, tag] of inside(b))
    for (const [id, simple] of inside(tag)) {
      const name =
        id === 0x67c8 ? text(child(simple, 0x45a3))?.toUpperCase() : undefined;
      if (name) out[name] ??= text(child(simple, 0x4487));
    }
  return {
    title: out.TITLE ?? null,
    artist: out.ARTIST ?? null,
    album: out.ALBUM ?? null,
    track: null,
    year: null,
    cover: null,
  };
}

/** The picture among the files that a .mka brings along. */
function coverIn(b: Uint8Array): Blob | null {
  for (const [id, file] of inside(b)) {
    const data = id === 0x61a7 ? child(file, 0x465c) : null;
    const cover = data && coverOf(data);
    if (cover) return cover;
  }
  return null;
}

export async function readWebm(
  src: Source
): Promise<{ sound: Packed | Vorbis; tags: SongTags }> {
  let track: Track | null = null;
  let tags = noTags();
  let seconds = 0;
  /** Nanoseconds at the end of the last packet that are not to be heard. */
  let padding = 0;
  const sizes: number[] = [];
  const ticks: number[] = [];
  const where: Stretches = { at: [], size: [] };
  for (let at = 0; at < src.size;) {
    const e = element(await src.at(at, 12), 0);
    if (!e) break;
    const start = at + e.at;
    if (e.id === ID.segment || e.id === ID.cluster || e.id === ID.group) {
      at = start;
      continue;
    }
    // Cut off here.
    if (e.size === null || start + e.size > src.size) break;
    at = start + e.size;
    const body = async () =>
      (e.size! <= TAGS_MAX
        ? await src.at(start, e.size!)
        : new Uint8Array()
      ).slice(0, e.size!);
    if (e.id === ID.info) {
      const info = await body();
      seconds =
        (float(child(info, 0x4489)) * (whole(child(info, 0x2ad7b1)) || 1e6)) /
        1e9;
      tags.title ??= text(child(info, 0x7ba9));
    } else if (e.id === ID.tracks && !track) track = soundTrack(await body());
    else if (e.id === ID.tags) tags = eitherTags(tagsIn(await body()), tags);
    else if (e.id === ID.files) tags.cover ??= coverIn(await body());
    else if (e.id === ID.padding) padding = whole(await body());
    else if ((e.id === ID.simpleBlock || e.id === ID.block) && track) {
      const b = await src.at(start, 16);
      let n = 1;
      while (n < 8 && !(b[0] & (0x80 >> (n - 1)))) n++;
      if ((b[0] & (0xff >> n)) * 256 ** (n - 1) + be(b, 1, n - 1) !== track.no)
        continue;
      // Several packets in one block are not used for sound like this.
      if (b[n + 2] & 6) throw damaged();
      const head = n + 3;
      const samples =
        track.codec === 'A_OPUS' ? opusSamples(b.subarray(head, e.size)) : 1;
      if (!samples || e.size <= head) continue;
      padding = 0;
      sizes.push(e.size - head);
      ticks.push(samples);
      addStretch(where, start + head, e.size - head);
    }
  }
  if (!track || !sizes.length) throw damaged();
  if (track.codec === 'A_VORBIS') {
    if (!seconds || !track.rate) throw damaged();
    return {
      sound: {
        kind: 'vorbis',
        setup: vorbisSetup(track.setup),
        rate: track.rate,
        channels: track.channels,
        sizes,
        where,
        length: Math.ceil(seconds * track.rate),
      },
      tags,
    };
  }
  if (track.codec !== 'A_OPUS')
    throw unknownFormat(track.codec.replace(/^A_/, ''));
  const made = opusEntry(track.setup);
  const all = sum(ticks);
  if (!made || all <= made.skip) throw damaged();
  const after = Math.round((padding * 48000) / 1e9);
  return {
    sound: {
      entry: made.entry,
      timescale: 48000,
      sizes,
      ticks,
      where,
      skip: made.skip,
      length: Math.max(1, all - made.skip - (after < 5760 ? after : 0)),
    },
    tags,
  };
}

export const isWebm = (b: Uint8Array) => be(b, 0, 4) === ID.ebml;
