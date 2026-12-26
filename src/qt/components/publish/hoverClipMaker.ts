// Makes the hover clip (lib/hoverClip.ts) of a picked file, in the browser and in real time, while
// the form is filled in: a hidden video plays three short parts, a canvas takes the pictures,
// WebCodecs encodes them and mp4box puts them in a file. Nothing leaves the device here.
//
// It is an extra: whatever goes wrong (no encoder, a video that does not play, a window that is
// not on screen, no time left) means a video without a clip, never one that cannot be published.
import { useEffect, useRef } from 'react';
import { atMost } from '../../lib/core';
import {
  CLIP_FPS,
  CLIP_PART_SECONDS,
  CLIP_PARTS,
  clipOf,
  clipPlaces,
  clipSize,
  type HoverClip,
} from '../../lib/hoverClip';
import { openVideo, scoreOf, seek } from './media';

const BITRATE = 200_000;
/** Baseline 3.0: every device that plays H.264 plays it. */
const CODEC = 'avc1.42E01E';
/** The clip's clock: ticks a second. */
const TIMESCALE = 90_000;
/** One part may take this long: two seconds, and what a busy device needs on top. */
const PART_MS = 8000;
/** The whole clip, waiting for the window to be on screen not counted. */
const CLIP_MS = 60_000;
/** Fewer pictures than this in a part would only stutter. */
const PART_MIN_PICTURES = 8;
/** A place with a lower score (`scoreOf`) is dark or empty: look at the next one. */
const LIT = 5;
/** How often a part is taken again because the window left the screen meanwhile. */
const PART_TRIES = 3;

const aborted = () => new DOMException('Aborted', 'AbortError');

/** `work`, but no longer than until `signal` aborts: an encoder that never answers is let go too. */
function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(aborted());
    signal.addEventListener('abort', stop);
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
    if (signal.aborted) stop();
  });
}

/** WebCodecs are there only on a secure page (https, or the computer itself). */
export const canMakeClips = (): boolean =>
  typeof VideoEncoder === 'function' &&
  typeof VideoFrame === 'function' &&
  typeof HTMLVideoElement !== 'undefined' &&
  'requestVideoFrameCallback' in HTMLVideoElement.prototype;

/** Waits until the window is on screen: a hidden one gets no pictures from a video. */
function onScreen(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (!signal.aborted && document.hidden) return;
      document.removeEventListener('visibilitychange', check);
      signal.removeEventListener('abort', check);
      if (signal.aborted) reject(aborted());
      else resolve();
    };
    document.addEventListener('visibilitychange', check);
    signal.addEventListener('abort', check);
    check();
  });
}

/**
 * The encoder's settings. Some phones' encoders take only sizes that are multiples of 16; then the
 * picture is cut a little at the edges.
 */
async function encoderFor(size: {
  width: number;
  height: number;
}): Promise<VideoEncoderConfig | null> {
  const by16 = (n: number) => Math.max(16, 16 * Math.floor(n / 16));
  for (const { width, height } of [
    size,
    { width: by16(size.width), height: by16(size.height) },
  ]) {
    const config: VideoEncoderConfig = {
      codec: CODEC,
      width,
      height,
      bitrate: BITRATE,
      framerate: CLIP_FPS,
      latencyMode: 'quality',
      avc: { format: 'avc' },
    };
    const { supported } = await VideoEncoder.isConfigSupported(config);
    if (supported) return config;
  }
  return null;
}

/** Goes to the first of these places that is not dark; all of them dark: to the brightest. */
async function goToLight(
  video: HTMLVideoElement,
  places: number[],
  signal: AbortSignal
): Promise<number> {
  let best = { place: places[0], score: -Infinity };
  for (const place of places) {
    await seek(video, place, signal);
    const score = scoreOf(video);
    if (score > best.score) best = { place, score };
    if (score >= LIT) break;
  }
  if (Math.abs(video.currentTime - best.place) > 0.01)
    await seek(video, best.place, signal);
  return best.place;
}

/**
 * Plays one part and hands over its pictures: 15 a second at most, `time` in seconds from the
 * part's start. Rejects when it does not get to the end.
 */
function playPart(
  video: HTMLVideoElement,
  from: number,
  take: (time: number) => void,
  signal: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    let call = 0;
    let next = 0;
    const done = (e?: unknown) => {
      clearTimeout(timer);
      video.cancelVideoFrameCallback(call);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      signal.removeEventListener('abort', onAbort);
      video.pause();
      if (e) reject(e);
      else resolve();
    };
    const onEnded = () => done();
    const onError = () => done(new Error('unplayable'));
    const onAbort = () => done(aborted());
    const picture = (time: number) => {
      // The slot this picture falls into; the pictures of a 60 fps video share one, four each.
      const slot = Math.floor(time * CLIP_FPS + 0.01);
      if (slot < next) return;
      next = slot + 1;
      take(time);
    };
    const onFrame: VideoFrameRequestCallback = (_now, { mediaTime }) => {
      const time = mediaTime - from;
      if (time >= CLIP_PART_SECONDS) return done();
      call = video.requestVideoFrameCallback(onFrame);
      try {
        if (time > 0) picture(time);
      } catch (e) {
        done(e);
      }
    };
    const timer = window.setTimeout(() => done(new Error('timeout')), PART_MS);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    signal.addEventListener('abort', onAbort);
    if (signal.aborted) return onAbort();
    call = video.requestVideoFrameCallback(onFrame);
    // The picture it stands on is the part's first.
    picture(0);
    video.play().catch(done);
  });
}

interface Encoded {
  data: Uint8Array<ArrayBuffer>;
  /** Microseconds. */
  time: number;
  key: boolean;
}

/** The encoded pictures as an MP4 file. mp4box is loaded only now. */
async function toMp4(
  pictures: Encoded[],
  config: VideoEncoderConfig,
  description: ArrayBuffer
): Promise<Uint8Array<ArrayBuffer>> {
  const { createFile } = await import('mp4box');
  const ticks = (us: number) => Math.round((us * TIMESCALE) / 1e6);
  const end = CLIP_PARTS * CLIP_PART_SECONDS * TIMESCALE;
  const mp4 = createFile();
  mp4.init({
    brands: ['iso5', 'iso6', 'mp41'],
    timescale: TIMESCALE,
    duration: end,
    width: config.width,
    height: config.height,
  });
  const track = mp4.addTrack({
    type: 'avc1',
    name: 'video',
    language: 'und',
    timescale: TIMESCALE,
    width: config.width,
    height: config.height,
    duration: end,
    media_duration: end,
    avcDecoderConfigRecord: description,
  });
  pictures.forEach((p, i) => {
    const start = ticks(p.time);
    const next = i + 1 < pictures.length ? ticks(pictures[i + 1].time) : end;
    mp4.addSample(track, p.data, {
      duration: next - start,
      dts: start,
      cts: start,
      is_sync: p.key,
    });
  });
  const stream = mp4.getBuffer();
  return new Uint8Array(stream.buffer as ArrayBuffer, 0, stream.byteLength);
}

function toDataUrl(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(new Blob([bytes], { type: 'video/mp4' }));
  });
}

async function make(
  file: File,
  signal: AbortSignal,
  onProgress: (fraction: number) => void
): Promise<HoverClip | null> {
  const opened = await openVideo(file, signal);
  const { video, duration } = opened;
  let encoder: VideoEncoder | null = null;
  let shots: VideoFrame[] = [];
  const drop = () => {
    shots.forEach((s) => s.close());
    shots = [];
  };
  try {
    const places = clipPlaces(duration);
    const { videoWidth: w, videoHeight: h } = video;
    if (!places || !w || !h) return null;
    const config = await untilStopped(encoderFor(clipSize(w, h)), signal);
    if (!config) return null;

    const { width, height } = config;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Fills the clip's picture without changing the video's shape.
    const k = Math.max(width / w, height / h);
    const dx = (width - w * k) / 2;
    const dy = (height - h * k) / 2;

    const pictures: Encoded[] = [];
    let description: ArrayBuffer | null = null;
    let broken: unknown = null;
    encoder = new VideoEncoder({
      output(chunk, meta) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        pictures.push({
          data,
          time: chunk.timestamp,
          key: chunk.type === 'key',
        });
        const d = meta?.decoderConfig?.description;
        if (d && !description)
          description = (
            ArrayBuffer.isView(d)
              ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
              : new Uint8Array(d).slice()
          ).buffer as ArrayBuffer;
      },
      error(e) {
        broken = e;
      },
    });
    encoder.configure(config);

    const at: number[] = [];
    for (let part = 0; part < places.length; part++) {
      // The pictures are kept until the part is complete: one that the window left halfway is
      // taken again.
      for (let tries = 1; ; tries++) {
        await onScreen(signal);
        let hid = false;
        const onHide = () => {
          hid ||= document.hidden;
        };
        document.addEventListener('visibilitychange', onHide);
        try {
          at[part] = await goToLight(video, places[part], signal);
          await playPart(
            video,
            at[part],
            (time) => {
              ctx.drawImage(video, dx, dy, w * k, h * k);
              const timestamp = Math.round(
                (part * CLIP_PART_SECONDS + time) * 1e6
              );
              shots.push(new VideoFrame(canvas, { timestamp }));
            },
            signal
          );
          if (shots.length < PART_MIN_PICTURES)
            throw new Error('too few pictures');
          break;
        } catch (e) {
          drop();
          if (signal.aborted) throw aborted();
          if (!hid || tries === PART_TRIES) throw e;
        } finally {
          document.removeEventListener('visibilitychange', onHide);
        }
      }
      if (broken) throw broken;
      shots.forEach((s, i) => encoder!.encode(s, { keyFrame: i === 0 }));
      drop();
      onProgress((part + 1) / places.length);
    }
    await untilStopped(encoder.flush(), signal);
    if (broken) throw broken;
    if (!description || !pictures[0]?.key) return null;
    const mp4 = await untilStopped(
      toMp4(pictures, config, description),
      signal
    );
    const clip: HoverClip = {
      v: 1,
      data: await toDataUrl(mp4),
      at,
      len: CLIP_PART_SECONDS,
      fileSize: file.size,
    };
    // The same check as every reader's: what they would not show is not published.
    return clipOf({ hoverClip: clip, fileSize: file.size });
  } finally {
    drop();
    if (encoder && encoder.state !== 'closed') encoder.close();
    opened.close();
  }
}

/**
 * The clip of a file, or null when none can be made. `signal` stops it (then it rejects, with an
 * AbortError); `onProgress` tells how much of it is done, 0 to 1.
 */
export async function makeClip(
  file: File,
  signal: AbortSignal,
  onProgress: (fraction: number) => void = () => undefined
): Promise<HoverClip | null> {
  if (!canMakeClips()) return null;
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  signal.addEventListener('abort', onAbort);
  if (signal.aborted) stop.abort();
  // Time spent out of sight does not count: nothing can be done then.
  let left = CLIP_MS;
  const clock = window.setInterval(() => {
    if (!document.hidden && (left -= 1000) <= 0) stop.abort();
  }, 1000);
  try {
    return await make(file, stop.signal, onProgress);
  } catch {
    if (signal.aborted) throw aborted();
    return null;
  } finally {
    clearInterval(clock);
    signal.removeEventListener('abort', onAbort);
  }
}

// ---------------------------------------------------------------- the publish windows' queue

/** How long Publish waits at most, for clips that are at least half done. */
const PUBLISH_WAIT_MS = 5000;

/**
 * The clip of each file, null when none can be made. Kept by the picked file itself, so it goes
 * along when the window changes its kind (Video, Movie, TV Series), and goes when the file does.
 */
const made = new WeakMap<File, HoverClip | null>();
/** Who wants clips of which files: the first of them that has none yet is made next. */
const wanted = new Map<object, File[]>();
/** One at a time, in the whole app. */
let making: {
  file: File;
  done: number;
  ctrl: AbortController;
  end: Promise<void>;
} | null = null;

const isWanted = (file: File) =>
  [...wanted.values()].some((files) => files.includes(file));

function next(): void {
  if (making) {
    if (!isWanted(making.file)) making.ctrl.abort();
    return;
  }
  const file = [...wanted.values()].flat().find((f) => !made.has(f));
  if (!file) return;
  const ctrl = new AbortController();
  const job = { file, done: 0, ctrl, end: Promise.resolve() };
  making = job;
  job.end = makeClip(file, ctrl.signal, (done) => (job.done = done))
    .then(
      (clip) => void made.set(file, clip),
      // Stopped: made from the start if it is wanted again.
      () => undefined
    )
    .then(() => {
      making = null;
      next();
    });
}

/** `owner` wants clips of these files from now on, and no longer of the ones it named before. */
function want(owner: object, files: File[]): void {
  if (files.length) wanted.set(owner, files);
  else wanted.delete(owner);
  next();
}

/**
 * Makes the clips of these picked files, one after the other, while `on`. Files that are dropped,
 * `on` turning false and closing the window stop the one being made.
 */
export function useHoverClips(files: File[], on: boolean): void {
  const owner = useRef<object>({});
  const now = on ? files : [];
  // The same files in a new list are no change; `made` and `next` compare the files themselves.
  const latest = useRef<File[]>([]);
  useEffect(() => {
    if (
      now.length === latest.current.length &&
      now.every((f, i) => f === latest.current[i])
    )
      return;
    latest.current = now;
    want(owner.current, now);
  });
  useEffect(() => {
    const me = owner.current;
    return () => {
      latest.current = [];
      want(me, []);
    };
  }, []);
}

/**
 * The clips to publish with these files, for those that have one. Waits a few seconds at most, and
 * only for a clip that is at least half done. Call it before the window stops wanting clips
 * (`useHoverClips`), so that one goes on.
 */
export async function clipsToPublish(
  files: File[]
): Promise<Map<File, HoverClip>> {
  const job = making;
  if (job && files.includes(job.file) && job.done >= 0.5) {
    const me = {};
    want(me, [job.file]);
    await atMost(PUBLISH_WAIT_MS, job.end);
    want(me, []);
  }
  return new Map(
    files.flatMap((f): [File, HoverClip][] => {
      const clip = made.get(f);
      return clip ? [[f, clip]] : [];
    })
  );
}
