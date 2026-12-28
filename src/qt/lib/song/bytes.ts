// A song's file, read a piece at a time: a mix of hours is never in memory as a whole. And the few
// ways to read a number or a word out of its bytes. Pure (a Blob is all it needs), as is the rest of
// this folder: scripts/test-song-*.mjs.
import { phrase, PhraseError } from '../i18n.ts';

/** Why a song cannot be published, in words of ours. */
export class SongError extends PhraseError {}

export const damaged = () =>
  new SongError(
    phrase('This song is damaged or cut off, so it cannot be read.')
  );

/** A format that no browser plays, or that cannot be read here. */
export const unknownFormat = (format: string) =>
  new SongError(
    phrase(
      'Q-Tube cannot read songs in {format}. Convert it to MP3, M4A (AAC), FLAC or WAV first.',
      { format }
    )
  );

export const aborted = () => new DOMException('Aborted', 'AbortError');

const PIECE = 1 << 20;

/** A file read a piece at a time, wherever it is asked for. */
export class Source {
  readonly size: number;
  private readonly blob: Blob;
  private readonly signal?: AbortSignal;
  private readonly onRead?: (done: number) => void;
  private piece: Uint8Array = new Uint8Array(0);
  private from = 0;

  /** `onRead` hears how far into the file it is, 0 to 1. */
  constructor(
    blob: Blob,
    o: { signal?: AbortSignal; onRead?: (done: number) => void } = {}
  ) {
    this.blob = blob;
    this.size = blob.size;
    this.signal = o.signal;
    this.onRead = o.onRead;
  }

  /** The bytes at a place and those behind it: `need` at least, fewer only at the end of the file. */
  async at(place: number, need: number): Promise<Uint8Array> {
    const end = Math.min(this.size, place + need);
    if (place < this.from || end > this.from + this.piece.length) {
      this.piece = await this.read(place, Math.max(need, PIECE));
      this.from = place;
      this.onRead?.(Math.min(1, place / this.size));
    }
    return this.piece.subarray(place - this.from);
  }

  /** Exactly these bytes, null when the file does not have them all. */
  async exactly(place: number, size: number): Promise<Uint8Array | null> {
    if (size < 0 || place < 0 || place + size > this.size) return null;
    return (await this.at(place, size)).slice(0, size);
  }

  private async read(place: number, size: number) {
    if (this.signal?.aborted) throw aborted();
    let bytes: ArrayBuffer;
    try {
      bytes = await this.blob.slice(place, place + size).arrayBuffer();
    } catch {
      // Moved, changed or deleted since it was picked.
      throw new SongError(
        phrase('This file can no longer be read. Choose it again.')
      );
    }
    if (this.signal?.aborted) throw aborted();
    return new Uint8Array(bytes);
  }
}

/** Lets the page go on for a moment. Not with a timer: those hardly run behind another tab. */
export const rest = (): Promise<void> =>
  new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });

/** A big-endian number of up to 6 bytes; what lies past the end counts as 0. */
export function be(b: Uint8Array, at: number, size: number): number {
  let n = 0;
  for (let i = 0; i < size; i++) n = n * 256 + (b[at + i] ?? 0);
  return n;
}

/** The same with the little end first. */
export function le(b: Uint8Array, at: number, size: number): number {
  let n = 0;
  for (let i = size - 1; i >= 0; i--) n = n * 256 + (b[at + i] ?? 0);
  return n;
}

/** Bytes as letters, one each. */
export const letters = (b: Uint8Array, at: number, size: number): string =>
  String.fromCharCode(...b.subarray(at, at + size));

export function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
