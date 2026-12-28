// Writing the parts of an MP4 file by hand (ISO BMFF "boxes"), and finding them in one: for the sound
// of a video saved on its own (lib/audio.ts) and for a song that becomes a video (lib/song). Pure, no
// page.

/** Bytes put together one after the other; numbers are written with the big end first. */
export class W {
  private parts: Uint8Array[] = [];
  length = 0;
  u8(n: number) {
    this.bytes(Uint8Array.of(n & 255));
  }
  u16(n: number) {
    this.bytes(Uint8Array.of((n >>> 8) & 255, n & 255));
  }
  u32(n: number) {
    this.bytes(
      Uint8Array.of(
        (n >>> 24) & 255,
        (n >>> 16) & 255,
        (n >>> 8) & 255,
        n & 255
      )
    );
  }
  u64(n: number) {
    this.u32(Math.floor(n / 2 ** 32));
    this.u32(n % 2 ** 32);
  }
  /** A long table at once: one by one, a song's hundred thousand numbers take seconds. */
  u32s(list: ArrayLike<number>) {
    const out = new DataView(new ArrayBuffer(4 * list.length));
    for (let i = 0; i < list.length; i++) out.setUint32(4 * i, list[i]);
    this.bytes(new Uint8Array(out.buffer));
  }
  str(s: string) {
    this.bytes(new TextEncoder().encode(s));
  }
  zeros(n: number) {
    this.bytes(new Uint8Array(n));
  }
  bytes(b: Uint8Array) {
    this.parts.push(b);
    this.length += b.length;
  }
  done(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const p of this.parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}

/** What `fill` writes, as bytes. */
export function written(fill: (w: W) => void): Uint8Array<ArrayBuffer> {
  const w = new W();
  fill(w);
  return w.done();
}

export function box(type: string, ...body: Uint8Array[]): Uint8Array {
  const w = new W();
  const size = 8 + body.reduce((n, b) => n + b.length, 0);
  w.u32(size);
  // A type is four bytes as written ("\u00a9nam" is A9 6E 61 6D, not UTF-8).
  w.bytes(Uint8Array.from(type, (c) => c.charCodeAt(0) & 255));
  for (const b of body) w.bytes(b);
  return w.done();
}

export function full(
  type: string,
  version: number,
  flags: number,
  fill: (w: W) => void
): Uint8Array {
  const w = new W();
  w.u8(version);
  w.u8((flags >>> 16) & 255);
  w.u16(flags & 0xffff);
  fill(w);
  return box(type, w.done());
}

/** The matrix that turns and moves nothing. */
export const UNITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

/** What a music player shows for the sound. */
export interface SoundTags {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
}

/** Tag text: no control characters (a line break in a title shows as a space). */
export const tagText = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\t\n\r\u2028\u2029]+/g, ' ')
    .replace(/\p{Cc}/gu, '')
    .trim();

/** moov/udta/meta/ilst with the title, artist and album, as iTunes writes them; null when there are none. */
export function tagBox(tags?: SoundTags): Uint8Array | null {
  const items: Uint8Array[] = [];
  for (const [type, value] of [
    ['\u00a9nam', tags?.title],
    ['\u00a9ART', tags?.artist],
    ['\u00a9alb', tags?.album],
  ] as const) {
    const text = value ? tagText(value) : '';
    if (!text) continue;
    const data = new W();
    data.u32(1); // UTF-8 text
    data.u32(0); // no locale
    data.str(text);
    items.push(box(type, box('data', data.done())));
  }
  if (!items.length) return null;
  const hdlr = full('hdlr', 0, 0, (w) => {
    w.u32(0);
    w.str('mdir');
    w.str('appl');
    w.zeros(8);
    w.u8(0);
  });
  return box(
    'udta',
    full('meta', 0, 0, (w) => {
      w.bytes(hdlr);
      w.bytes(box('ilst', ...items));
    })
  );
}

// ---------------------------------------------------------------- finding them

/** The boxes in these bytes, one after the other: [type, body]. Stops at one that is cut off. */
export function* boxesIn(b: Uint8Array): Generator<[string, Uint8Array]> {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 0;
  while (at + 8 <= b.length) {
    let size = dv.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= b.length) {
      size = Number(dv.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = b.length - at;
    if (size < head || at + size > b.length) return;
    yield [
      String.fromCharCode(...b.subarray(at + 4, at + 8)),
      b.subarray(at + head, at + size),
    ];
    at += size;
  }
}

/** The body of the first box at the end of this path. */
export function boxAt(b: Uint8Array, ...path: string[]): Uint8Array | null {
  for (const [type, body] of boxesIn(b))
    if (type === path[0])
      return path.length > 1 ? boxAt(body, ...path.slice(1)) : body;
  return null;
}
