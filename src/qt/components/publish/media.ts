// Reading a picked video in the browser: checks that it will play for others, its length, and
// frames for the thumbnail and the hover preview. Nothing leaves the device here.
import Compressor from 'compressorjs';
import { t } from '../../lib/i18n.ts';
import { EXTRACT_COUNT, MAX_VIDEO_BYTES } from '../../lib/publishVideo';

export interface Frame {
  /** Seconds into the video. */
  time: number;
  /** Thumbnail candidate: WebP, up to 1200 px wide. */
  cover: string;
  /** Hover frame: WebP, within 640 x 360. */
  extract: string;
  /** How much is going on in the picture; black or blank frames score low. */
  score: number;
}

export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
  frames: Frame[];
}

type Size = { maxWidth: number; maxHeight: number; quality: number };

const COVER: Size = { maxWidth: 1200, maxHeight: 1200, quality: 0.6 };
/**
 * Hover frames fit a 16:9 box, so upright phone videos give small frames too. Four of these and
 * the thumbnail keep the metadata DOCUMENT well under the 1 MiB public nodes take in one request
 * (measured on real QDN frames: about 360 KB upright, 430-540 KB landscape, as Hub sends it). The
 * original editor's 750 px wide frames with no height limit came to about 2 MB for upright video.
 */
const EXTRACT: Size = { maxWidth: 640, maxHeight: 360, quality: 0.7 };

/**
 * Smaller settings, tried in turn when a video's metadata is still too large to publish (very
 * detailed pictures): first the hover frames, then the thumbnail too.
 */
export const SHRINK_STEPS: { extract: Size; cover: Size | null }[] = [
  { extract: { maxWidth: 480, maxHeight: 270, quality: 0.6 }, cover: null },
  {
    extract: { maxWidth: 480, maxHeight: 270, quality: 0.5 },
    cover: { maxWidth: 960, maxHeight: 960, quality: 0.5 },
  },
  {
    extract: { maxWidth: 320, maxHeight: 180, quality: 0.5 },
    cover: { maxWidth: 720, maxHeight: 720, quality: 0.45 },
  },
];

// ---------------------------------------------------------------- checks before reading

let mediaInfo: Promise<{
  analyze(file: File): Promise<unknown>;
} | null> | null = null;

/** MediaInfo (WebAssembly) is loaded the first time a video is checked. */
function loadMediaInfo() {
  if (!mediaInfo) {
    mediaInfo = import('mediainfo.js')
      .then(({ default: factory }) =>
        factory({
          format: 'object',
          locateFile: () => `${import.meta.env.BASE_URL}MediaInfoModule.wasm`,
        })
      )
      .then((mi) => ({
        analyze: (file: File) =>
          mi.analyzeData(
            file.size,
            async (size: number, offset: number) =>
              new Uint8Array(
                await file.slice(offset, offset + size).arrayBuffer()
              )
          ),
      }))
      .catch(() => null);
  }
  return mediaInfo;
}

type Track = { '@type'?: string; Format?: string; CodecID?: string };

const BAD_AUDIO = /^(AC-3|E-AC-3|DTS|TrueHD|MLP FBA|AMR)/i;

/**
 * Whether the file can be published: a problem blocks it (as in the original editor: larger
 * than 2 GB, MKV, H.265), a warning does not.
 */
export async function checkVideo(
  file: File
): Promise<{ problem: string | null; warning: string | null }> {
  if (file.size > MAX_VIDEO_BYTES)
    return {
      problem: t('This file is larger than 2 GB, the most QDN takes in one file.'),
      warning: null,
    };
  if (file.size === 0) return { problem: t('This file is empty.'), warning: null };
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'mkv')
    return {
      problem:
        t('MKV files do not play in browsers. Convert it to MP4 or WebM first.'),
      warning: null,
    };
  if (
    file.type &&
    !file.type.startsWith('video/') &&
    !file.type.startsWith('audio/')
  )
    return { problem: t('This is not a video file.'), warning: null };
  const mi = await loadMediaInfo();
  if (!mi) return { problem: null, warning: null };
  try {
    const r = (await mi.analyze(file)) as {
      media?: { track?: Track[] };
    } | null;
    const tracks = r?.media?.track ?? [];
    const video = tracks.find((x) => x['@type'] === 'Video');
    const audio = tracks.find((x) => x['@type'] === 'Audio');
    if (
      video &&
      /hevc|h\.?265/i.test(`${video.Format} ${video.CodecID ?? ''}`)
    ) {
      return {
        problem:
          t('This video uses H.265 (HEVC), which most browsers cannot play. Convert it to H.264, VP9 or AV1 first.'),
        warning: null,
      };
    }
    if (audio?.Format && BAD_AUDIO.test(audio.Format)) {
      return {
        problem: null,
        warning: t('Its sound ({format}) does not play in most browsers, so viewers may hear nothing. AAC or Opus sound works everywhere.', { format: audio.Format }),
      };
    }
  } catch {
    /* unreadable here; the browser decides below */
  }
  return { problem: null, warning: null };
}

// ---------------------------------------------------------------- frames

function scale(w: number, h: number, maxWidth: number, maxHeight = Infinity) {
  const k = Math.min(1, maxWidth / w, maxHeight / h);
  return {
    width: Math.max(1, Math.round(w * k)),
    height: Math.max(1, Math.round(h * k)),
  };
}

/** A WebP data URL of `source`, scaled to fit. */
function encode(
  source: CanvasImageSource,
  w: number,
  h: number,
  size: Size
): string {
  const { width, height } = scale(w, h, size.maxWidth, size.maxHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('Canvas unavailable'));
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL('image/webp', size.quality);
}

/** Contrast of a small copy of the frame, minus a penalty for near-black or near-white. */
export function scoreOf(source: CanvasImageSource): number {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 18;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 0;
  ctx.drawImage(source, 0, 0, 32, 18);
  const px = ctx.getImageData(0, 0, 32, 18).data;
  let sum = 0;
  let sq = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    sum += y;
    sq += y * y;
  }
  const mean = sum / n;
  const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return sd - (mean < 28 ? 40 : 0) - (mean > 232 ? 30 : 0);
}

/** One frame of a playing or paused video element, as a thumbnail and a hover frame. */
export function grabFrame(video: HTMLVideoElement): Frame {
  const w = video.videoWidth;
  const h = video.videoHeight;
  return {
    time: video.currentTime,
    cover: encode(video, w, h, COVER),
    extract: encode(video, w, h, EXTRACT),
    score: scoreOf(video),
  };
}

function waitFor(
  el: HTMLMediaElement,
  events: string[],
  ms: number,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    const done = (fn: () => void) => {
      clearTimeout(timer);
      events.forEach((ev) => el.removeEventListener(ev, onEvent));
      el.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onEvent = (e: Event) => done(() => resolve(e.type));
    const onError = () => done(() => reject(new Error('unplayable')));
    const onAbort = () =>
      done(() => reject(new DOMException('Aborted', 'AbortError')));
    const timer = window.setTimeout(
      () => done(() => reject(new Error('timeout'))),
      ms
    );
    events.forEach((ev) => el.addEventListener(ev, onEvent));
    el.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort);
  });
}

export async function seek(
  video: HTMLVideoElement,
  time: number,
  signal?: AbortSignal
) {
  const p = waitFor(video, ['seeked'], 15_000, signal);
  video.currentTime = time;
  await p;
  // Some engines report the seek before the picture is decoded.
  if (video.readyState < 2)
    await waitFor(video, ['loadeddata', 'canplay'], 5000, signal).catch(
      () => undefined
    );
}

/** Where a video element finds it, and what to do once it is not needed any more. */
export function addressOf(file: File | string): [url: string, free: () => void] {
  if (typeof file === 'string') return [file, () => undefined];
  const url = URL.createObjectURL(file);
  return [url, () => URL.revokeObjectURL(url)];
}

/** A picked file, or one on the node (its address), in a hidden video element. Call `close` when done with it, whatever happens. */
export async function openVideo(
  file: File | string,
  signal?: AbortSignal
): Promise<{ video: HTMLVideoElement; duration: number; close(): void }> {
  const [url, free] = addressOf(file);
  const video = document.createElement('video');
  const close = () => {
    video.removeAttribute('src');
    video.load();
    video.remove();
    free();
  };
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // Kept in the page (but invisible): some engines do not decode frames of a detached element.
  video.setAttribute('aria-hidden', 'true');
  video.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(video);
  try {
    const loaded = waitFor(video, ['loadedmetadata'], 30_000, signal);
    video.src = url;
    await loaded.catch((e) => {
      if ((e as Error).name === 'AbortError') throw e;
      throw new Error(
        t('This video does not play in browsers. MP4 (H.264 or AV1) or WebM works everywhere.')
      );
    });
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // Recorded WebM files often leave the length out: seeking far ahead makes the browser find it.
      const found = waitFor(
        video,
        ['durationchange', 'seeked'],
        15_000,
        signal
      ).catch(() => '');
      video.currentTime = 1e101;
      await found;
      duration = video.duration;
      video.currentTime = 0;
    }
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error(t('Could not tell how long this video is.'));
    return { video, duration, close };
  } catch (e) {
    close();
    throw e;
  }
}

/**
 * Reads the video's length and four frames, one at a random point in each quarter (the hover
 * preview, as the original editor takes them). Frames are skipped when the file has no picture.
 */
export async function readVideo(
  file: File | string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal
): Promise<VideoInfo> {
  const { video, duration, close } = await openVideo(file, signal);
  try {
    onProgress?.(0.2);
    const width = video.videoWidth;
    const height = video.videoHeight;
    const frames: Frame[] = [];
    if (width > 0 && height > 0) {
      const section = duration / EXTRACT_COUNT;
      for (let i = 0; i < EXTRACT_COUNT; i++) {
        const at = Math.min(
          Math.max(Math.random() * section + i * section, 0.05),
          Math.max(duration - 0.1, 0)
        );
        try {
          await seek(video, at, signal);
          frames.push(grabFrame(video));
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
        }
        onProgress?.(0.2 + (0.8 * (i + 1)) / EXTRACT_COUNT);
      }
    }
    return { duration, width, height, frames };
  } finally {
    close();
  }
}

// ---------------------------------------------------------------- pictures

/** A picked image, or the one in a song's file, as a thumbnail: WebP, within 1200 x 1200 (as a frame thumbnail). */
export function imageToCover(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    new Compressor(file, {
      quality: COVER.quality,
      maxWidth: COVER.maxWidth,
      maxHeight: COVER.maxHeight,
      mimeType: 'image/webp',
      success(result) {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(
            String(reader.result).replace(/^data:[^;]*;/, 'data:image/webp;')
          );
        reader.onerror = () => reject(new Error(t('Could not read that image.')));
        reader.readAsDataURL(result);
      },
      error() {
        reject(new Error(t('Could not read that image. Try a JPG or PNG.')));
      },
    });
  });
}

/** Q-Share's own limits for the picture of a share. */
const SHARE_THUMB = { side: 640, bytes: 200 * 1024 };

/** A cover (a file, or a data URL) as the picture of a share on Q-Share. */
export async function shareThumb(cover: Blob | string): Promise<File> {
  const url = typeof cover === 'string' ? cover : URL.createObjectURL(cover);
  try {
    const img = await picture(url);
    for (const [side, quality] of [
      [SHARE_THUMB.side, 0.85],
      [SHARE_THUMB.side, 0.6],
      [SHARE_THUMB.side / 2, 0.6],
    ]) {
      const made = encode(img, img.naturalWidth, img.naturalHeight, {
        maxWidth: side,
        maxHeight: side,
        quality,
      });
      // (Not with fetch: the node lets a page load nothing of the kind.)
      const [head, body] = made.split(',');
      const data = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      if (data.length <= SHARE_THUMB.bytes)
        return new File([data], 'thumbnail.webp', {
          type: /^data:([^;]*)/.exec(head)?.[1] || 'image/webp',
        });
    }
    throw new Error(t('Could not read that image.'));
  } finally {
    if (typeof cover !== 'string') URL.revokeObjectURL(url);
  }
}

async function picture(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
}

/** The picture of a song's video as its thumbnail and as a hover frame. */
export const stillPictures = (picture: HTMLCanvasElement) => ({
  cover: encode(picture, picture.width, picture.height, COVER),
  extract: encode(picture, picture.width, picture.height, EXTRACT),
});

/** Hover frames from a picture, for a file without any picture of its own. */
export async function coverToExtracts(cover: string): Promise<string[]> {
  const img = await picture(cover);
  const one = encode(img, img.naturalWidth, img.naturalHeight, EXTRACT);
  return Array.from({ length: EXTRACT_COUNT }, () => one);
}

/** The hover frames of a video that has a clip: older apps show them, and the document has room for both. */
export const framesBesideClip = (extracts: string[]): Promise<string[]> =>
  Promise.all(extracts.map((x) => shrinkPicture(x, SHRINK_STEPS[0].extract)));

/** A picture (a data URL) encoded again at a smaller size. */
export async function shrinkPicture(
  dataUrl: string,
  size: Size
): Promise<string> {
  const img = await picture(dataUrl);
  return encode(img, img.naturalWidth, img.naturalHeight, size);
}

/** The frame with the most going on, for the automatic thumbnail. */
export function bestFrame(frames: Frame[]): Frame | null {
  return frames.reduce<Frame | null>(
    (best, f) => (!best || f.score > best.score ? f : best),
    null
  );
}
