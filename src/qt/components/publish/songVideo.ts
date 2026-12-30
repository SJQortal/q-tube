// A song as a video: the sound of its file as it is, and one picture that stays. Everything happens
// in the browser, in a moment for most songs: only the picture is encoded, and that once, however
// long the song is. What is read out of the file is in lib/song.
import { phrase } from '../../lib/i18n.ts';
import { MAX_VIDEO_BYTES } from '../../lib/publishVideo';
import { aborted, SongError, Source } from '../../lib/song/bytes.ts';
import { partsOf, songMp4 } from '../../lib/song/mp4.ts';
import {
  isSongFile as isSong,
  readSongFile,
  SONG_ACCEPT,
} from '../../lib/song/read.ts';
import { isPacked, type Song } from '../../lib/song/sound.ts';
import {
  STILL_HEIGHT,
  STILL_WIDTH,
  stillOf,
  toI420,
  type Still,
} from '../../lib/song/still.ts';
import { checkOpus, toOpus } from './songOpus';
import { openPicture, songPicture } from './songPicture';

export { SONG_ACCEPT, songPicture };

/** By its type, else by its ending. A video that is an .mp4 or .webm is none. */
export const isSongFile = (f: File): boolean => isSong(f);

export interface SongInfo {
  /** Seconds. */
  duration: number;
  /** The sound goes into the video as it is; otherwise it is converted to Opus first. */
  copied: boolean;
  /** From the file's own tags. */
  title: string | null;
  artist: string | null;
  album: string | null;
  /** Its number on the album (lib/song/tags.ts). */
  track: number | null;
  year: number | null;
  /** The picture in the file. */
  cover: Blob | null;
}

/** What was read, for as long as the file is picked: its video needs it again. */
const known = new WeakMap<File, Song>();

async function songOf(
  file: File,
  o: { signal?: AbortSignal; onProgress?: (done: number) => void }
): Promise<Song> {
  const song = known.get(file) ?? (await readSongFile(file, o));
  known.set(file, song);
  return song;
}

/** Reads its tags and its length. Throws, in words for the person, when it cannot be published. */
export async function readSong(
  file: File,
  signal?: AbortSignal
): Promise<SongInfo> {
  const { sound, tags, duration } = await songOf(file, { signal });
  const copied = isPacked(sound);
  if (!copied) await checkOpus(sound);
  else if (file.size > MAX_VIDEO_BYTES)
    throw new SongError(
      phrase('This file is larger than 2 GB, the most QDN takes in one file.')
    );
  const cover =
    tags.cover &&
    (await openPicture(tags.cover).then(
      () => tags.cover,
      () => null
    ));
  if (signal?.aborted) throw aborted();
  return {
    duration,
    copied,
    title: tags.title,
    artist: tags.artist,
    album: tags.album,
    track: tags.track,
    year: tags.year,
    cover,
  };
}

// ---------------------------------------------------------------- the picture

/** A whole picture is at most this big, where the encoder has a smaller one to offer. */
const KEY_MAX = 128 * 1024;

/**
 * The encoder's settings, for a second's worth of one picture. The browser's own encoder first: a
 * graphics card's is no faster for one picture, and each has its own ways.
 */
async function encoding(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function')
    return null;
  for (const hardwareAcceleration of [
    'prefer-software',
    'no-preference',
  ] as const)
    for (const [framerate, bitrate] of [
      [1, 1_000_000],
      [30, 6_000_000],
    ]) {
      const config: VideoEncoderConfig = {
        codec: 'avc1.42001f',
        width: STILL_WIDTH,
        height: STILL_HEIGHT,
        framerate,
        bitrate,
        latencyMode: 'quality',
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      const ok = await VideoEncoder.isConfigSupported(config).catch(() => null);
      if (ok?.supported) return config;
    }
  return null;
}

let can: Promise<boolean> | null = null;
/** Whether this browser can make the picture. */
export const canMakeSongVideo = (): Promise<boolean> =>
  (can ??= encoding().then(Boolean));

async function encodeStill(picture: HTMLCanvasElement): Promise<Still> {
  const none = () =>
    new SongError(phrase('This browser cannot make a video of a song.'));
  const config = await encoding();
  const g = picture.getContext('2d');
  if (!config || !g) throw none();
  const dots = toI420(
    g.getImageData(0, 0, STILL_WIDTH, STILL_HEIGHT).data,
    STILL_WIDTH,
    STILL_HEIGHT
  );
  const pictures: Uint8Array[] = [];
  let setup: Uint8Array | null = null;
  let broken: unknown = null;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      if (chunk.type === 'key') pictures.push(b);
      const d = meta?.decoderConfig?.description;
      if (d)
        setup = (
          ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
            : new Uint8Array(d)
        ).slice();
    },
    error: (e) => (broken = e),
  });
  try {
    encoder.configure(config);
    // Twice: encoders begin carefully, and the second one is much sharper.
    for (let i = 0; i < 2; i++) {
      const frame = new VideoFrame(dots, {
        format: 'I420',
        codedWidth: STILL_WIDTH,
        codedHeight: STILL_HEIGHT,
        timestamp: (i * 1e6) / config.framerate!,
        colorSpace: {
          primaries: 'bt709',
          transfer: 'bt709',
          matrix: 'bt709',
          fullRange: false,
        },
      });
      encoder.encode(frame, { keyFrame: true });
      frame.close();
    }
    await encoder.flush();
  } catch (e) {
    broken ??= e;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  const best =
    pictures[1] &&
    (pictures[1].length <= KEY_MAX || pictures[1].length <= pictures[0].length)
      ? pictures[1]
      : pictures[0];
  const still = !broken && setup && best ? stillOf(setup, best) : null;
  if (!still) throw none();
  return still;
}

// ---------------------------------------------------------------- the video

/**
 * The song as an MP4 with this picture. `onProgress` tells how much is done, 0 to 1; `signal` stops
 * it (then it rejects with an AbortError).
 */
export async function makeSongVideo(
  file: File,
  info: SongInfo,
  picture: HTMLCanvasElement,
  o: { signal?: AbortSignal; onProgress?: (done: number) => void } = {}
): Promise<File> {
  const { signal, onProgress } = o;
  const still = await encodeStill(picture);
  if (signal?.aborted) throw aborted();
  const { sound } = await songOf(file, { signal });
  const packed = isPacked(sound)
    ? { file, sound }
    : await toOpus(file, sound, {
        signal,
        onProgress: (done) => onProgress?.(0.98 * done),
      });
  const pieces = songMp4(packed.sound, still, info);
  const from = isPacked(sound) ? 0 : 0.98;
  const src = new Source(packed.file, { signal });
  const parts = await partsOf(
    pieces,
    packed.file,
    async (at, size) => (await src.at(at, size)).slice(0, size),
    (done) => {
      if (signal?.aborted) throw aborted();
      onProgress?.(from + (1 - from) * done);
    }
  );
  if (signal?.aborted) throw aborted();
  onProgress?.(1);
  return new File(
    parts,
    `${file.name.replace(/\.[^.]*$/, '') || file.name}.mp4`,
    { type: 'video/mp4', lastModified: file.lastModified }
  );
}
