// The picture of a song's video: one picture that an encoder made, and the frames after it that say
// "nothing changed". Those are written here, in about ten bytes each: an encoder's own ones go on
// sharpening the picture, so it would pulse with every new beginning, and they cost more than the
// picture itself. H.264, the kind that every device plays (baseline).
import { box, written } from '../mp4Boxes.ts';
import { be, joined } from './bytes.ts';

export const STILL_WIDTH = 1280;
export const STILL_HEIGHT = 720;

/** Colours as HD video has them (BT.709), half as many as there are dots. */
export function toI420(
  rgba: Uint8ClampedArray,
  w: number,
  h: number
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array((w * h * 3) / 2);
  for (let i = 0, p = 0; i < w * h; i++, p += 4)
    out[i] =
      16.5 +
      0.182586 * rgba[p] +
      0.614231 * rgba[p + 1] +
      0.062007 * rgba[p + 2];
  const u = w * h;
  const v = u + u / 4;
  const row = 4 * w;
  let k = 0;
  for (let y = 0; y < h; y += 2)
    for (let p = y * row; p < (y + 1) * row; p += 8, k++) {
      const four = (c: number) =>
        (rgba[p + c] +
          rgba[p + 4 + c] +
          rgba[p + row + c] +
          rgba[p + row + 4 + c]) /
        4;
      const [r, g, b] = [four(0), four(1), four(2)];
      out[u + k] = 128.5 - 0.100644 * r - 0.338572 * g + 0.439216 * b;
      out[v + k] = 128.5 + 0.439216 * r - 0.398942 * g - 0.040274 * b;
    }
  return out;
}

// ---------------------------------------------------------------- bits

class Bits {
  private readonly b: Uint8Array;
  at = 0;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  u(n: number): number {
    let v = 0;
    for (; n > 0; n--, this.at++)
      v = v * 2 + ((this.b[this.at >> 3] >> (7 - (this.at & 7))) & 1);
    return v;
  }
  /** A number that is as long as it is big. */
  ue(): number {
    let n = 0;
    while (n < 32 && !this.u(1)) n++;
    return 2 ** n - 1 + this.u(n);
  }
}

class BitWriter {
  private readonly bits: number[] = [];
  u(value: number, n: number): this {
    for (let i = n - 1; i >= 0; i--)
      this.bits.push(Math.floor(value / 2 ** i) & 1);
    return this;
  }
  ue(value: number): this {
    const n = Math.floor(Math.log2(value + 1));
    return this.u(0, n).u(value + 1, n + 1);
  }
  copy(from: Bits, n: number): this {
    for (; n > 0; n--) this.u(from.u(1), 1);
    return this;
  }
  /** As a unit of the stream: ended, and with nothing in it that looks like the start of one. */
  unit(head: number): Uint8Array<ArrayBuffer> {
    this.u(1, 1);
    while (this.bits.length % 8) this.u(0, 1);
    const out = [head];
    let zeros = 0;
    for (let i = 0; i < this.bits.length; i += 8) {
      const byte = this.bits.slice(i, i + 8).reduce((a, x) => a * 2 + x, 0);
      if (zeros === 2 && byte < 4) {
        out.push(3);
        zeros = 0;
      }
      out.push(byte);
      zeros = byte ? 0 : zeros + 1;
    }
    return Uint8Array.from(out);
  }
}

/** What is in a unit, without the bytes put in so that nothing in it looks like the start of one. */
function plain(unit: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 1; i < unit.length; i++)
    if (unit[i] !== 3 || i < 3 || unit[i - 1] || unit[i - 2]) out.push(unit[i]);
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------- the frames

export interface Still {
  /** The video's entry in an MP4. */
  entry: Uint8Array;
  /** The picture. */
  key: Uint8Array;
  /** The frame that comes `n` frames after it: the same picture. */
  same: (n: number) => Uint8Array;
}

/** A unit as an MP4 has it: how long it is comes first. */
const withSize = (unit: Uint8Array) =>
  written((w) => {
    w.u32(unit.length);
    w.bytes(unit);
  });

/** The units of a picture as the encoder gives it, each after its length of `width` bytes. */
function unitsOf(b: Uint8Array, width: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at + width < b.length;) {
    const size = be(b, at, width);
    out.push(b.subarray(at + width, at + width + size));
    at += width + size;
  }
  return out;
}

/**
 * The still video of one encoded picture. `setup` is what the encoder says about itself (an "avcC").
 * Null for a stream of a kind that is not made here: then there is no video.
 */
export function stillOf(setup: Uint8Array, picture: Uint8Array): Still | null {
  const spsSize = be(setup, 6, 2);
  const sps = setup.subarray(8, 8 + spsSize);
  const ppsAt = 8 + spsSize + 1;
  const pps = setup.subarray(ppsAt + 2, ppsAt + 2 + be(setup, ppsAt, 2));
  const slices = unitsOf(picture, (setup[4] & 3) + 1).filter(
    (u) => (u[0] & 31) === 5
  );
  // Baseline, or Main as far as it is the same: the profiles above say more about themselves.
  if (![66, 77].includes(sps[1]) || pps.length < 2 || !slices.length)
    return null;

  // What the sequence says that a frame needs to know.
  const s = new Bits(plain(sps));
  s.u(24);
  s.ue();
  const frameBits = s.ue() + 4;
  const order = s.ue();
  if (order === 1) return null;
  const orderBits = order === 0 ? s.ue() + 4 : 0;
  const refs = s.ue();
  s.u(1);
  const wide = s.ue() + 1;
  const high = s.ue() + 1;
  if (!s.u(1) || !refs) return null; // frames in halves; no frame may look at another
  s.u(1);
  if (s.u(1)) for (let i = 0; i < 4; i++) s.ue(); // cut at the edges
  const known = s.at;

  // What a picture says.
  const p = new Bits(plain(pps));
  const ppsNo = p.ue();
  p.ue();
  if (p.u(1)) return null; // packed in another way
  const bothOrders = p.u(1);
  if (p.ue()) return null;
  const refsUsed = p.ue();
  p.ue();
  const weighed = p.u(1);
  p.u(2);
  p.ue(); // these three can be below zero: here only their length matters
  p.ue();
  p.ue();
  const smoothing = p.u(1);
  p.u(1);
  const again = p.u(1);

  const same = (n: number) => {
    const w = new BitWriter();
    w.ue(0).ue(5).ue(ppsNo);
    w.u(n % 2 ** frameBits, frameBits);
    if (order === 0) w.u((2 * n) % 2 ** orderBits, orderBits);
    if (order === 0 && bothOrders) w.ue(0);
    if (again) w.ue(0);
    w.u(refsUsed ? 1 : 0, 1);
    if (refsUsed) w.ue(0); // only the frame before
    w.u(0, 1);
    if (weighed) w.ue(0).ue(0).u(0, 2);
    w.u(0, 1);
    w.ue(0);
    if (smoothing) w.ue(1); // none: it is smoothed already
    w.ue(wide * high); // as many blocks as there are stay what they were
    return withSize(w.unit(0x41));
  };

  // The sequence again, with what a player should know and not every encoder says: the colours are
  // those of HD video, and no frame is shown later than it comes.
  const sequence = new BitWriter().copy(new Bits(plain(sps)), known);
  sequence.u(1, 1);
  sequence.u(1, 1).u(1, 8); // square dots
  sequence.u(0, 1);
  sequence.u(1, 1).u(5, 3).u(0, 1).u(1, 1).u(1, 8).u(1, 8).u(1, 8);
  sequence.u(0, 1).u(0, 1).u(0, 1).u(0, 1).u(0, 1);
  sequence.u(1, 1).u(1, 1).ue(0).ue(0).ue(11).ue(11).ue(0).ue(refs);
  const spsOut = sequence.unit(sps[0]);

  return {
    entry: box(
      'avc1',
      written((w) => {
        w.zeros(6);
        w.u16(1);
        w.zeros(16);
        w.u16(STILL_WIDTH);
        w.u16(STILL_HEIGHT);
        w.u32(0x480000);
        w.u32(0x480000);
        w.zeros(4);
        w.u16(1);
        w.zeros(32);
        w.u16(24);
        w.u16(0xffff);
      }),
      box(
        'avcC',
        written((w) => {
          w.u8(1);
          w.bytes(spsOut.subarray(1, 4));
          w.u8(0xff); // lengths of 4 bytes
          w.u8(0xe1);
          w.u16(spsOut.length);
          w.bytes(spsOut);
          w.u8(1);
          w.u16(pps.length);
          w.bytes(pps);
        })
      ),
      box(
        'colr',
        written((w) => {
          w.str('nclx');
          w.u16(1);
          w.u16(1);
          w.u16(1);
          w.u8(0);
        })
      )
    ),
    key: joined(slices.map(withSize)),
    same,
  };
}
