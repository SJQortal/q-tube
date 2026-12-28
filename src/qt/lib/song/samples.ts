// Decoded sound on its way to Opus, which knows one speed (48000 a second) and here at most two
// channels. It comes in pieces, so nothing of it is kept but what the next piece needs.

export const OPUS_RATE = 48000;

/** The channels of 1 to 8 as files have them: left, right, middle, bass (F), behind. */
const PLACES = [
  'M',
  'LR',
  'LRC',
  'LRlr',
  'LRClr',
  'LRCFlr',
  'LRCFblr',
  'LRCFlrlr',
];
const SOFTER = Math.SQRT1_2;

/** How loud a channel is on the left (or right) side. */
const share = (place: string, side: 'L' | 'R') =>
  place === side
    ? 1
    : place === side.toLowerCase() || place === 'C' || place === 'b'
      ? SOFTER
      : 0;

/** More than two channels as two: the bass is left out, as everywhere. */
export function toStereo(
  planes: Float32Array<ArrayBuffer>[]
): Float32Array<ArrayBuffer>[] {
  if (planes.length <= 2) return planes;
  const places = PLACES[planes.length - 1];
  return (['L', 'R'] as const).map((side) => {
    const out = new Float32Array(planes[0].length);
    const shares = planes.map((_, c) => share(places[c], side));
    // Never louder than the loudest a file can be.
    const all = shares.reduce((a, b) => a + b, 0);
    planes.forEach((p, c) => {
      const k = shares[c] / all;
      if (k) for (let i = 0; i < out.length; i++) out[i] += k * p[i];
    });
    return out;
  });
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Bessel's I0, for the window below. */
function bessel(x: number): number {
  let [sum, term] = [1, 1];
  for (let k = 1; term > sum * 1e-12; k++) sum += term *= (x / (2 * k)) ** 2;
  return sum;
}

/** Waves of the slower of both speeds on each side that a new sample is made from. */
const WAVES = 24;
const SHARP = 9;

/** One channel at another speed. */
export class Resampler {
  /** A new sample lies `up`-ths between two old ones, and the next is `down` of them further. */
  private readonly up: number;
  private readonly down: number;
  private readonly half: number;
  private readonly weights: Float32Array[] = [];
  private kept: Float32Array<ArrayBuffer>;
  /** The place of the next new sample in `kept`: whole ones and `up`-ths. */
  private at: number;
  private part = 0;

  constructor(from: number, to = OPUS_RATE) {
    const g = gcd(from, to);
    this.up = to / g;
    this.down = from / g;
    // Going down, what the slower speed cannot hold is taken out.
    const cut = Math.min(1, to / from) * 0.96;
    this.half = Math.ceil(WAVES / cut);
    for (let p = 0; p < this.up; p++) {
      const w = new Float32Array(2 * this.half);
      let all = 0;
      for (let i = 0; i < w.length; i++) {
        const x = i - this.half + 1 - p / this.up;
        const wave = x ? Math.sin(Math.PI * cut * x) / (Math.PI * x) : cut;
        const edge = 1 - (x / this.half) ** 2;
        w[i] =
          edge > 0
            ? (wave * bessel(SHARP * Math.sqrt(edge))) / bessel(SHARP)
            : 0;
        all += w[i];
      }
      this.weights.push(w.map((x) => x / all));
    }
    this.kept = new Float32Array(this.half - 1);
    this.at = this.half - 1;
  }

  /** The new samples that can be made once these are here. */
  push(more: Float32Array): Float32Array<ArrayBuffer> {
    const { up, down, half } = this;
    const x = new Float32Array(this.kept.length + more.length);
    x.set(this.kept);
    x.set(more, this.kept.length);
    const out = new Float32Array(
      Math.max(0, Math.ceil(((x.length - half - this.at) * up) / down)) + 1
    );
    let n = 0;
    for (; this.at + half < x.length; n++) {
      const w = this.weights[this.part];
      const from = this.at - half + 1;
      let s = 0;
      for (let i = 0; i < w.length; i++) s += w[i] * x[from + i];
      out[n] = s;
      this.part += down;
      this.at += Math.floor(this.part / up);
      this.part %= up;
    }
    const drop = Math.min(x.length, this.at - half + 1);
    this.kept = x.slice(drop);
    this.at -= drop;
    return out.slice(0, n);
  }

  /** The last ones: silence comes after the end. */
  end(): Float32Array<ArrayBuffer> {
    return this.push(new Float32Array(this.half));
  }
}
