// Songs that browsers cannot play inside an MP4 (WAV, and Vorbis from an Ogg file) become Opus here,
// with the browser's own encoder. They go through it a second at a time: an hour of them is 700 MB.
import { phrase } from '../../lib/i18n.ts';
import { aborted, joined, SongError, Source } from '../../lib/song/bytes.ts';
import { opusEntry, opusSamples } from '../../lib/song/ogg.ts';
import { OPUS_RATE, Resampler, toStereo } from '../../lib/song/samples.ts';
import {
  packetsOf,
  type Packed,
  type Pcm,
  type Vorbis,
} from '../../lib/song/sound.ts';
import { pcmChannel } from '../../lib/song/wav.ts';

/** Samples in a packet: 20 ms. */
const PACKET = 960;
/** Encoded sound is handed over this much at a time; the browser keeps big ones on the disk. */
const BATCH = 4 << 20;
/** So many pieces may wait for a coder. */
const AHEAD = 24;

type Planes = Float32Array<ArrayBuffer>[];

const encoding = (channels: number): AudioEncoderConfig => ({
  codec: 'opus',
  sampleRate: OPUS_RATE,
  numberOfChannels: channels,
  bitrate: channels === 1 ? 112_000 : 192_000,
});

/** What its decoder has to know first: the three headers in one, with their lengths before them. */
function decoding(s: Vorbis): AudioDecoderConfig {
  const long = (n: number) => [
    ...new Array<number>(Math.floor(n / 255)).fill(255),
    n % 255,
  ];
  return {
    codec: 'vorbis',
    sampleRate: s.rate,
    numberOfChannels: s.channels,
    description: joined([
      Uint8Array.from([
        2,
        ...long(s.setup[0].length),
        ...long(s.setup[1].length),
      ]),
      ...s.setup,
    ]),
  };
}

/** Throws when this browser cannot do it. */
export async function checkOpus(s: Pcm | Vorbis): Promise<void> {
  const can =
    typeof AudioEncoder === 'function' &&
    (await AudioEncoder.isConfigSupported(encoding(Math.min(2, s.channels))))
      .supported &&
    (s.kind === 'pcm' ||
      (typeof AudioDecoder === 'function' &&
        (await AudioDecoder.isConfigSupported(decoding(s))).supported));
  if (!can)
    throw new SongError(
      phrase(
        'This browser cannot convert {format} files. Choose the song as an MP3, M4A, FLAC or Opus file.',
        {
          format: s.kind === 'pcm' ? 'WAV' : 'OGG (Vorbis)',
        }
      )
    );
}

/**
 * Waits until a coder has worked off enough of what it was given. It says so itself: timers hardly
 * run behind another tab, and are only here for when it fails.
 */
async function room(
  coder: AudioEncoder | AudioDecoder,
  failed: () => unknown
): Promise<void> {
  const waiting = () =>
    'encodeQueueSize' in coder ? coder.encodeQueueSize : coder.decodeQueueSize;
  while (waiting() > AHEAD && !failed())
    await new Promise<void>((go) => {
      const timer = setTimeout(go, 200);
      coder.addEventListener(
        'dequeue',
        () => {
          clearTimeout(timer);
          go();
        },
        { once: true }
      );
    });
  if (failed()) throw failed();
}

async function* wavSamples(src: Source, s: Pcm): AsyncGenerator<Planes> {
  const step = s.width * s.channels;
  const piece = step * s.rate;
  for (let at = 0; at < s.size; at += piece) {
    const size = Math.min(piece, s.size - at);
    const b = (await src.at(s.at + at, size)).subarray(0, size);
    yield Array.from({ length: s.channels }, (_, c) => pcmChannel(b, s, c));
  }
}

async function* vorbisSamples(src: Source, s: Vorbis): AsyncGenerator<Planes> {
  let broken: unknown = null;
  let ready: Planes[] = [];
  const decoder = new AudioDecoder({
    output(d) {
      ready.push(
        Array.from({ length: d.numberOfChannels }, (_, planeIndex) => {
          const p = new Float32Array(d.numberOfFrames);
          d.copyTo(p, { planeIndex, format: 'f32-planar' });
          return p;
        })
      );
      d.close();
    },
    error: (e) => (broken = e),
  });
  try {
    decoder.configure(decoding(s));
    let left = s.length;
    const take = function* () {
      const list = ready;
      ready = [];
      for (const planes of list) {
        const n = Math.min(left, planes[0].length);
        if (n)
          yield n < planes[0].length
            ? planes.map((p) => p.slice(0, n))
            : planes;
        left -= n;
      }
    };
    let i = 0;
    for await (const data of packetsOf(src, s)) {
      decoder.decode(
        new EncodedAudioChunk({
          type: 'key',
          timestamp: i++ * 1000,
          data: data as Uint8Array<ArrayBuffer>,
        })
      );
      await room(decoder, () => broken);
      yield* take();
    }
    await decoder.flush();
    yield* take();
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
}

/** The song as Opus: the packets in a new file, and where they are in it. */
export async function toOpus(
  file: Blob,
  s: Pcm | Vorbis,
  o: { signal?: AbortSignal; onProgress?: (done: number) => void } = {}
): Promise<{ file: Blob; sound: Packed }> {
  await checkOpus(s);
  const src = new Source(file, { signal: o.signal });
  const channels = Math.min(2, s.channels);
  const sizes: number[] = [];
  const ticks: number[] = [];
  const done: Blob[] = [];
  let batch: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  let head: Uint8Array | null = null;
  let broken: unknown = null;
  const encoder = new AudioEncoder({
    output(chunk, meta) {
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      sizes.push(b.length);
      ticks.push(opusSamples(b));
      batch.push(b);
      size += b.length;
      if (size >= BATCH) {
        done.push(new Blob(batch));
        [batch, size] = [[], 0];
      }
      const d = meta?.decoderConfig?.description;
      if (d && !head)
        head = (
          ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
            : new Uint8Array(d)
        ).slice();
    },
    error: (e) => (broken = e),
  });
  let given = 0;
  const give = async (planes: Planes) => {
    const n = planes[0].length;
    if (!n) return;
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: OPUS_RATE,
      numberOfFrames: n,
      numberOfChannels: channels,
      timestamp: Math.round((given / OPUS_RATE) * 1e6),
      data: joinedPlanes(planes),
    });
    given += n;
    encoder.encode(data);
    data.close();
    await room(encoder, () => broken);
  };
  try {
    encoder.configure(encoding(channels));
    const faster =
      s.rate === OPUS_RATE
        ? null
        : Array.from({ length: channels }, () => new Resampler(s.rate));
    let read = 0;
    for await (const planes of s.kind === 'pcm'
      ? wavSamples(src, s)
      : vorbisSamples(src, s)) {
      if (o.signal?.aborted) throw aborted();
      read += planes[0].length;
      const two = toStereo(planes);
      await give(faster ? two.map((p, c) => faster[c].push(p)) : two);
      o.onProgress?.(Math.min(1, read / s.length));
    }
    if (faster) await give(faster.map((f) => f.end()));
    // What was really there: a damaged file has less than it says.
    const length = Math.min(given, Math.round((read * OPUS_RATE) / s.rate));
    // The encoder is late by a few milliseconds: with silence after the song its end comes out too.
    await give(
      Array.from({ length: channels }, () => new Float32Array(2 * PACKET))
    );
    await encoder.flush();
    if (broken) throw broken;
    const made = opusEntry(head ?? defaultHead(channels));
    if (!made || !length || ticks.includes(0))
      throw new Error('no sound came out');
    return {
      file: new Blob([...done, ...batch]),
      sound: {
        entry: made.entry,
        timescale: OPUS_RATE,
        sizes,
        ticks,
        where: { at: [0], size: [sizes.reduce((a, b) => a + b, 0)] },
        skip: made.skip,
        length,
      },
    };
  } catch (e) {
    if (o.signal?.aborted) throw aborted();
    if (e instanceof SongError) throw e;
    throw new SongError(phrase('This song could not be converted.'));
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

function joinedPlanes(planes: Planes): Float32Array<ArrayBuffer> {
  const out = new Float32Array(planes.length * planes[0].length);
  planes.forEach((p, i) => out.set(p, i * p.length));
  return out;
}

/** For a browser that does not say: Opus begins 312 samples early. */
function defaultHead(channels: number): Uint8Array {
  const b = new Uint8Array(19);
  b.set(new TextEncoder().encode('OpusHead'));
  const dv = new DataView(b.buffer);
  b[8] = 1;
  b[9] = channels;
  dv.setUint16(10, 312, true);
  dv.setUint32(12, OPUS_RATE, true);
  return b;
}
