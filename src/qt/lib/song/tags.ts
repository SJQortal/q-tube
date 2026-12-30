// The title, artist, album and picture that a song's file has in it: ID3 (MP3, also at the start of
// AAC and in WAV), Vorbis comments (FLAC, Ogg, Opus) and iTunes' own (M4A). Files come from anywhere:
// every size in them is checked, and tags that make no sense count as none.
import { boxAt, boxesIn } from '../mp4Boxes.ts';
import { be, joined, le, letters, type Source } from './bytes.ts';

export interface SongTags {
  title: string | null;
  artist: string | null;
  album: string | null;
  /** Its number on the album, behind that of the disc: 2003 is the third one of the second. */
  track: number | null;
  /** The year it came out. */
  year: number | null;
  cover: Blob | null;
}

export const noTags = (): SongTags => ({
  title: null,
  artist: null,
  album: null,
  track: null,
  year: null,
  cover: null,
});

/** What `a` has, and `b` where it has nothing. */
export const eitherTags = (a: SongTags, b: SongTags): SongTags => ({
  title: a.title ?? b.title,
  artist: a.artist ?? b.artist,
  album: a.album ?? b.album,
  track: a.track ?? b.track,
  year: a.year ?? b.year,
  cover: a.cover ?? b.cover,
});

/** A bigger picture is no cover. */
export const COVER_MAX = 20 * 1024 * 1024;
/** Tags bigger than this are not read: a cover of that size and what is written around it. */
export const TAGS_MAX = 32 * 1024 * 1024;
const TEXT_MAX = 500;

/** A tag's text without what is no text; null when nothing is left. */
export function tidy(text: string | null | undefined): string | null {
  const s = (text ?? '')
    .replace(/[\s\u2028\u2029]+/gu, ' ')
    .replace(/[\p{Cc}\uFEFF\uFFFD]/gu, '')
    .trim();
  return Array.from(s).slice(0, TEXT_MAX).join('') || null;
}

/** "3" or "3/12", and the disc in the same way. */
function trackOf(
  track: string | null | undefined,
  disc: string | null | undefined
): number | null {
  const [n, d] = [parseInt(track ?? '', 10), parseInt(disc ?? '', 10)];
  return n > 0 && n < 1000 ? 1000 * (d > 0 ? d : 1) + n : null;
}

/** "1998", or a whole date that begins with it. */
function yearOf(text: string | null | undefined): number | null {
  const n = Number(/^\d{4}(?!\d)/.exec(text ?? '')?.[0]);
  return n >= 1900 && n < 2100 ? n : null;
}

/** A picture's type from its first bytes. */
function pictureType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (be(b, 0, 4) === 0x89504e47) return 'image/png';
  if (letters(b, 0, 4) === 'GIF8') return 'image/gif';
  if (letters(b, 0, 4) === 'RIFF' && letters(b, 8, 4) === 'WEBP')
    return 'image/webp';
  if (letters(b, 0, 2) === 'BM') return 'image/bmp';
  if (/^ftypavi[fs]/.test(letters(b, 4, 8))) return 'image/avif';
  return null;
}

export function coverOf(b: Uint8Array): Blob | null {
  const type = b.length > 16 && b.length <= COVER_MAX ? pictureType(b) : null;
  return type ? new Blob([b.slice()], { type }) : null;
}

/** The front cover, else the first picture that is one. */
class Pictures {
  private best: { rank: number; cover: Blob } | null = null;
  /** `use` is what the file says it shows: 3 is the front, 1 and 2 are icons. */
  add(use: number, data: Uint8Array): void {
    const rank = use === 3 ? 2 : use === 1 || use === 2 ? 0 : 1;
    if (this.best && this.best.rank >= rank) return;
    const cover = coverOf(data);
    if (cover) this.best = { rank, cover };
  }
  get cover(): Blob | null {
    return this.best?.cover ?? null;
  }
}

// ---------------------------------------------------------------- ID3v2

/** Four bytes of seven bits each. */
const syncsafe = (b: Uint8Array, at: number) =>
  ((b[at] & 127) << 21) |
  ((b[at + 1] & 127) << 14) |
  ((b[at + 2] & 127) << 7) |
  (b[at + 3] & 127);

/** Takes out the zero that is written behind every 0xFF, so that no player sees sound there. */
function synced(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

const ENCODINGS = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'];

function id3Text(encoding: number, b: Uint8Array): string {
  let name = ENCODINGS[encoding];
  if (!name) return '';
  if (encoding === 1 && b[0] === 0xfe && b[1] === 0xff) name = 'utf-16be';
  return new TextDecoder(name).decode(b).replace(/^\uFEFF/, '');
}

/** Where a text that ends with a zero ends, and where the next thing begins. */
function textEnd(b: Uint8Array, from: number, wide: boolean): [number, number] {
  if (!wide) {
    const end = b.indexOf(0, from);
    return end < 0 ? [b.length, b.length] : [end, end + 1];
  }
  for (let i = from; i + 1 < b.length; i += 2)
    if (!b[i] && !b[i + 1]) return [i, i + 2];
  return [b.length, b.length];
}

/** The picture of an APIC (version 2: PIC) frame. */
function id3Picture(b: Uint8Array, version: number, pictures: Pictures): void {
  const wide = b[0] === 1 || b[0] === 2;
  let at = 4;
  if (version > 2) {
    const [end, next] = textEnd(b, 1, false);
    // Only an address of a picture elsewhere.
    if (letters(b, 1, Math.min(3, end - 1)) === '-->') return;
    at = next;
  }
  const [, data] = textEnd(b, at + 1, wide);
  pictures.add(b[at], b.subarray(data));
}

/** The frames of a tag (without its header). */
function id3Frames(b: Uint8Array, version: number, unsynced: boolean) {
  const words = new Map<string, string>();
  const pictures = new Pictures();
  const old = version === 2;
  const head = old ? 6 : 10;
  const isFrame = (at: number) =>
    at === b.length || !b[at] || /^[A-Z0-9]{3}/.test(letters(b, at, 3));
  let at = 0;
  while (at + head <= b.length && b[at]) {
    const name = letters(b, at, old ? 3 : 4);
    if (!/^[A-Z0-9 ]+$/.test(name)) break;
    let size = old ? be(b, at + 3, 3) : be(b, at + 4, 4);
    if (version === 4) {
      // Some writers forgot that these are seven bits a byte from this version on.
      const safe = syncsafe(b, at + 4);
      if (isFrame(at + head + safe) || !isFrame(at + head + size)) size = safe;
    }
    const flags = old ? 0 : b[at + 9];
    const from = at + head;
    at = from + size;
    if (!size || at > b.length) {
      if (size) break;
      continue;
    }
    const wanted =
      /^(TT2|TP1|TP2|TAL|TRK|TPA|TIT2|TPE1|TPE2|TALB|TRCK|TPOS|TYE|TYER|TDRC|PIC|APIC)$/.test(
        name
      );
    // Packed or locked ones are left out.
    if (!wanted || flags & (version === 4 ? 0x0c : 0xc0)) continue;
    let body = b.subarray(from, at);
    if (version === 3 && flags & 0x20) body = body.subarray(1);
    if (version === 4) {
      if (flags & 0x40) body = body.subarray(1);
      if (flags & 1) body = body.subarray(4);
      if (flags & 2 || unsynced) body = synced(body);
    }
    if (name.endsWith('PIC')) id3Picture(body, version, pictures);
    else if (!words.has(name) && body.length <= 1 << 16)
      words.set(
        name,
        // Several artists stand one after the other with a zero in between.
        id3Text(body[0], body.subarray(1))
          .split('\0')
          .filter((x) => x.trim())
          .join(', ')
      );
  }
  const word = (...names: string[]) =>
    names.reduce<string | null>((v, n) => v ?? tidy(words.get(n)), null);
  return {
    title: word('TIT2', 'TT2'),
    artist: word('TPE1', 'TP1', 'TPE2', 'TP2'),
    album: word('TALB', 'TAL'),
    track: trackOf(word('TRCK', 'TRK'), word('TPOS', 'TPA')),
    year: yearOf(word('TDRC', 'TYER', 'TYE')),
    cover: pictures.cover,
  };
}

/** How long the ID3v2 tag at the start of these bytes is as a whole, 0 when there is none. */
export function id3Size(b: Uint8Array): number {
  if (letters(b, 0, 3) !== 'ID3' || b[3] < 2 || b[3] > 4) return 0;
  if ((b[6] | b[7] | b[8] | b[9]) & 128) return 0;
  return 10 + syncsafe(b, 6) + (b[3] === 4 && b[5] & 0x10 ? 10 : 0);
}

/** A whole ID3v2 tag. */
export function readId3(tag: Uint8Array): SongTags {
  if (!id3Size(tag)) return noTags();
  const version = tag[3];
  const flags = tag[5];
  let body = tag.subarray(10, 10 + syncsafe(tag, 6));
  // Up to version 3 the zeros are in the sizes too, so they go first.
  if (version < 4 && flags & 0x80) body = synced(body);
  if (version > 2 && flags & 0x40)
    body = body.subarray(
      version === 3 ? 4 + be(body, 0, 4) : syncsafe(body, 0)
    );
  try {
    return id3Frames(body, version, Boolean(flags & 0x80));
  } catch {
    return noTags();
  }
}

/** The tags at the start of a file (some have several), and where what follows them begins. */
export async function id3AtStart(
  src: Source
): Promise<{ tags: SongTags; end: number }> {
  let tags = noTags();
  let end = 0;
  for (;;) {
    const size = id3Size(await src.at(end, 10));
    if (!size) return { tags, end };
    if (size <= TAGS_MAX)
      tags = eitherTags(tags, readId3(await src.at(end, size)));
    end += size;
  }
}

/** What is behind the sound of an MP3: ID3v1 (it has only short texts) and APE tags. */
export async function tagsAtEnd(
  src: Source
): Promise<{ tags: SongTags; start: number }> {
  let start = src.size;
  let tags = noTags();
  const last = await src.exactly(start - 128, 128);
  if (last && letters(last, 0, 3) === 'TAG') {
    const text = (at: number) =>
      tidy(id3Text(0, last.subarray(at, at + 30)).split('\0')[0]);
    tags = {
      ...noTags(),
      title: text(3),
      artist: text(33),
      album: text(63),
      year: yearOf(letters(last, 93, 4)),
    };
    start -= 128;
  }
  const foot = await src.exactly(start - 32, 32);
  if (foot && letters(foot, 0, 8) === 'APETAGEX') {
    // Its size is without the header, which bit 31 of the flags says is there.
    const size = le(foot, 12, 4) + (foot[23] & 0x80 ? 32 : 0);
    if (size >= 32 && size <= start) start -= size;
  }
  return { tags, start };
}

// ---------------------------------------------------------------- Vorbis comments

/** A FLAC picture: also in Ogg and Opus, as text. */
function flacPicture(b: Uint8Array, pictures: Pictures): void {
  let at = 4;
  at += 4 + be(b, at, 4); // its type
  at += 4 + be(b, at, 4); // what it shows, in words
  at += 16; // its width, height and colours
  const size = be(b, at, 4);
  if (at + 4 + size <= b.length)
    pictures.add(be(b, 0, 4), b.subarray(at + 4, at + 4 + size));
}

function base64(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Vorbis comments, and the pictures that FLAC keeps beside them. */
export function vorbisTags(
  comments: Uint8Array,
  beside: readonly Uint8Array[] = []
): SongTags {
  const words = new Map<string, string[]>();
  const pictures = new Pictures();
  for (const p of beside) flacPicture(p, pictures);
  const utf8 = new TextDecoder();
  let at = 4 + le(comments, 0, 4);
  const count = le(comments, at, 4);
  at += 4;
  for (let i = 0; i < count && at + 4 <= comments.length; i++) {
    const size = le(comments, at, 4);
    const from = at + 4;
    at = from + size;
    if (at > comments.length) break;
    const eq = comments.subarray(from, from + 40).indexOf(0x3d);
    if (eq < 1) continue;
    const name = letters(comments, from, eq).toUpperCase();
    const value = comments.subarray(from + eq + 1, at);
    if (name === 'METADATA_BLOCK_PICTURE') {
      const data = base64(utf8.decode(value));
      if (data) flacPicture(data, pictures);
    } else if (value.length <= 1 << 16) {
      const text = tidy(utf8.decode(value));
      if (text) words.set(name, [...(words.get(name) ?? []), text]);
    }
  }
  const artists = words.get('ARTIST') ?? words.get('ALBUMARTIST');
  return {
    title: words.get('TITLE')?.[0] ?? null,
    artist: artists ? tidy([...new Set(artists)].join(', ')) : null,
    album: words.get('ALBUM')?.[0] ?? null,
    track: trackOf(words.get('TRACKNUMBER')?.[0], words.get('DISCNUMBER')?.[0]),
    year: yearOf(words.get('DATE')?.[0] ?? words.get('YEAR')?.[0]),
    cover: pictures.cover,
  };
}

/** The other way round: "TITLE=…" and so on, as FLAC and Opus have them. */
export function vorbisComments(
  list: readonly string[]
): Uint8Array<ArrayBuffer> {
  const size = (n: number) =>
    Uint8Array.of(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24);
  const text = (s: string) => {
    const b = new TextEncoder().encode(s);
    return joined([size(b.length), b]);
  };
  return joined([text('Q-Tube'), size(list.length), ...list.map(text)]);
}

// ---------------------------------------------------------------- iTunes

/** The tags of an MP4's `moov` box. */
export function itunesTags(moov: Uint8Array): SongTags {
  // `meta` says its version first, except where QuickTime wrote it.
  const meta = boxAt(moov, 'udta', 'meta') ?? boxAt(moov, 'meta');
  const list = meta && (boxAt(meta.subarray(4), 'ilst') ?? boxAt(meta, 'ilst'));
  if (!list) return noTags();
  const words = new Map<string, string>();
  const pictures = new Pictures();
  for (const [type, body] of boxesIn(list))
    for (const [kind, data] of boxesIn(body)) {
      if (kind !== 'data' || data.length <= 8) continue;
      const value = data.subarray(8);
      if (type === 'covr') pictures.add(3, value);
      else if (type === 'trkn' || type === 'disk')
        words.set(type, String(be(value, 2, 2)));
      else if (!words.has(type) && value.length <= 1 << 16)
        words.set(
          type,
          new TextDecoder(be(data, 0, 4) === 2 ? 'utf-16be' : 'utf-8').decode(
            value
          )
        );
    }
  const word = (name: string) => tidy(words.get(name));
  return {
    title: word('\u00a9nam'),
    artist: word('\u00a9ART') ?? word('aART'),
    album: word('\u00a9alb'),
    track: trackOf(word('trkn'), word('disk')),
    year: yearOf(word('\u00a9day')),
    cover: pictures.cover,
  };
}

/** An ID3v2.3 tag with a title and an artist, which every player reads. */
export function id3Tag(title: string, artist: string): Uint8Array<ArrayBuffer> {
  const frame = (name: string, text: string) => {
    const body = new Uint8Array(3 + 2 * text.length);
    body.set([1, 0xff, 0xfe]);
    for (let i = 0; i < text.length; i++) {
      body[3 + 2 * i] = text.charCodeAt(i) & 255;
      body[4 + 2 * i] = text.charCodeAt(i) >> 8;
    }
    const head = new Uint8Array(10);
    head.set(Uint8Array.from(name, (c) => c.charCodeAt(0)));
    new DataView(head.buffer).setUint32(4, body.length);
    return joined([head, body]);
  };
  const frames = joined([
    ...(title ? [frame('TIT2', title)] : []),
    ...(artist ? [frame('TPE1', artist)] : []),
  ]);
  if (!frames.length) return frames;
  const n = frames.length;
  return joined([
    Uint8Array.of(0x49, 0x44, 0x33, 3, 0, 0),
    Uint8Array.of((n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127),
    frames,
  ]);
}
