// The short silent clip that plays while the pointer is over a video. Its publisher's browser
// makes it (components/publish/hoverClipMaker.ts) and it is kept in the video's metadata DOCUMENT
// as `hoverClip`: a field of its own, never one of the `extracts`, which older apps show as
// pictures. Here is what both sides agree on, without anything of the browser: how it looks, where
// it is taken, how large it may be, and the check of one that somebody else published.

/** Three parts of two seconds. */
export const CLIP_PARTS = 3;
export const CLIP_PART_SECONDS = 2;
/** Pictures a second. */
export const CLIP_FPS = 15;
/** The long and the short side at most, so upright videos get as many pixels as wide ones. */
const CLIP_LONG_SIDE = 426;
const CLIP_SHORT_SIDE = 240;
/** The most characters of `data` that are read or published: about 300 KB of video. */
export const CLIP_MAX_CHARS = 400_000;
/**
 * The most a DOCUMENT with a clip may weigh, as Hub sends it (base64). Without one it is
 * DOCUMENT_BUDGET (publishVideo.ts). Public nodes refuse request bodies over 1 MiB.
 */
export const CLIP_DOCUMENT_BUDGET = 850_000;
/**
 * The largest picture that is played, in pixels. A picture of one colour takes no room in the
 * document however large it is, and playing one of 8K takes two gigabytes of memory.
 */
const CLIP_MAX_PIXELS = 1280 * 720;
/** Shorter videos get none: the parts would overlap. */
export const CLIP_MIN_DURATION = 8;

export interface HoverClip {
  v: 1;
  /** `data:video/mp4;base64,…`: H.264, no sound. */
  data: string;
  /** Where each part starts in the video, in seconds, first to last. */
  at: number[];
  /** Seconds of each part. */
  len: number;
  /** Size in bytes of the file it was made from. Another one in the document: it shows an old file. */
  fileSize: number;
}

const PREFIX = 'data:video/mp4;base64,';
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSeconds = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * Only an MP4 in plain base64. The browser tells a file's kind from its first bytes, whatever its
 * name says, so they are looked at too: a playlist in here would make it load from other servers.
 */
function isMp4(data: string): boolean {
  if (data.length > CLIP_MAX_CHARS || !data.startsWith(PREFIX)) return false;
  const body = data.slice(PREFIX.length);
  if (body.length < 16 || body.length % 4 || /[^A-Za-z0-9+/]/.test(body.replace(/={1,2}$/, ''))) return false;
  return atob(body.slice(0, 12)).slice(4, 8) === 'ftyp';
}

/**
 * The clip of a metadata document, or null: there is none, it is of a version unknown here, it is
 * not what it should be (anyone can publish anything), or it is of another file: an app that does
 * not know clips may have replaced the file and kept the field.
 */
export function clipOf(doc: unknown): HoverClip | null {
  if (!isObject(doc) || !isObject(doc.hoverClip)) return null;
  const { v, data, at, len, fileSize } = doc.hoverClip;
  if (v !== 1 || typeof data !== 'string' || !isMp4(data)) return null;
  if (!Array.isArray(at) || at.length !== CLIP_PARTS || !at.every((t, i) => isSeconds(t) && (i === 0 || t > at[i - 1]))) return null;
  if (!isSeconds(len) || len < 0.5 || len > 10) return null;
  if (!isSeconds(fileSize) || fileSize === 0 || fileSize !== Number(doc.fileSize)) return null;
  return { v, data, at: [...(at as number[])], len, fileSize };
}

/** What the browser found in a clip: a picture (it may hold only sound), and not a huge one. */
export const isPlayable = (width: number, height: number): boolean => width * height > 0 && width * height <= CLIP_MAX_PIXELS;

/** The document without its clip; every other field stays. */
export function withoutClip<T extends object>(doc: T): Omit<T, 'hoverClip'> {
  const { hoverClip: _clip, ...rest } = doc as T & { hoverClip?: unknown };
  void _clip;
  return rest;
}

const utf8 = new TextEncoder();
/** How long a document's `data64` will be, without encoding it. */
export const documentSize = (doc: unknown): number => 4 * Math.ceil(utf8.encode(JSON.stringify(doc)).length / 3);

/** A document changed in another way (its title, its picture): too large with its clip, it goes without. */
export const fitClip = <T extends object>(doc: T): T | Omit<T, 'hoverClip'> => ('hoverClip' in doc && documentSize(doc) > CLIP_DOCUMENT_BUDGET ? withoutClip(doc) : doc);

/** The clip's picture size: the video's shape, never larger than the video, even numbers (H.264 needs them). */
export function clipSize(width: number, height: number): { width: number; height: number } {
  const k = Math.min(1, CLIP_LONG_SIDE / Math.max(width, height), CLIP_SHORT_SIDE / Math.min(width, height));
  const even = (n: number) => 2 * Math.max(1, Math.min(Math.round((n * k) / 2), Math.floor(n / 2)));
  return { width: even(width), height: even(height) };
}

/**
 * Where the clip is taken: for each part the places to look at, the first one unless it is dark.
 * About 15, 45 and 75 % of the video, the others up to 4 % away, and never so far that two parts
 * meet or the last one runs past the end. null: the video is too short.
 */
export function clipPlaces(duration: number): number[][] | null {
  if (!Number.isFinite(duration) || duration < CLIP_MIN_DURATION) return null;
  const away = Math.min(0.04 * duration, (0.3 * duration - CLIP_PART_SECONDS) / 2);
  // The very last moment of a video is often missing or black.
  const last = duration - CLIP_PART_SECONDS - 0.1;
  return [0.15, 0.45, 0.75].map((share) => {
    const places = [0, 0.5, -0.5, 1, -1].map((m) => Math.round(Math.min(share * duration + m * away, last) * 100) / 100);
    return [...new Set(places)];
  });
}
