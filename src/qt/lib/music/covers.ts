// The pictures of songs and albums. The node often has them not here yet, and takes a while to
// fetch one: asked with ?async=true it answers 404 at once and fetches it in the background. So a
// picture is asked for again until it comes, only while something on screen shows it, and few at a
// time. What waits for one shows a placeholder.
import { useEffect, useSyncExternalStore } from 'react';
import { request, resourceUrl } from '../core';
import { nodeFetch } from '../nodeFetch.ts';
import { fileKey } from './keys.ts';
import type { MusicFile } from './types.ts';

/** The node's address of a picture, for what loads it itself (the system's media controls). */
export const coverSrc = (c: MusicFile): string =>
  resourceUrl(c.service, c.name, c.identifier);

const AT_ONCE = 4;
const TIMEOUT = 60_000;
/** A bigger one is no cover. */
const SIZE_MAX = 6_000_000;
/** The pauses between the tries; then it is left until something shows it again. */
const PAUSES = [1500, 3000, 4000, 6000, 10_000, 15_000, 30_000, 60_000, 60_000];
/** After this many tries the node is asked whether there is one at all. */
const ASK_AFTER = 3;
/** Pictures kept that nothing shows now. */
const SPARE = 240;

interface Cover {
  file: MusicFile;
  /** blob: address once it came. */
  url: string | null;
  /** There is none, or it is no picture. */
  none: boolean;
  /** Those on screen that show it. */
  users: number;
  tries: number;
  /** When it is its turn. */
  at: number;
  busy: boolean;
}
const covers = new Map<string, Cover>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
let active = 0;
let timer = 0;

/** Starts what is due and shown, the last one that came on screen first. */
function pump(): void {
  clearTimeout(timer);
  if (document.hidden) return;
  const now = Date.now();
  let next = Infinity;
  for (const c of [...covers.values()].reverse()) {
    if (!c.users || c.url || c.none || c.busy || c.at === Infinity) continue;
    if (c.at > now) next = Math.min(next, c.at);
    else if (active < AT_ONCE) void load(c);
  }
  if (next < Infinity) timer = window.setTimeout(pump, next - now);
}
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', pump);

async function load(c: Cover): Promise<void> {
  active++;
  c.busy = true;
  const got = await picture(`${coverSrc(c.file)}?async=true`);
  if (got) c.url = got;
  else if (got === false) c.none = true;
  else {
    if (c.tries === ASK_AFTER && (await missing(c.file))) c.none = true;
    c.at = c.tries < PAUSES.length ? Date.now() + PAUSES[c.tries++] : Infinity;
  }
  c.busy = false;
  active--;
  if (c.url || c.none) changed();
  pump();
}

/** The picture as a blob: address; false when what comes is none, null when nothing came. */
async function picture(url: string): Promise<string | false | null> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await nodeFetch(url, { signal: ctrl.signal, priority: 'low' });
    if (!res.ok) return null;
    if (Number(res.headers.get('content-length')) > SIZE_MAX) {
      ctrl.abort();
      return false;
    }
    const src = URL.createObjectURL(await res.blob());
    const img = new Image();
    img.src = src;
    if (
      await img.decode().then(
        () => img.naturalWidth > 1,
        () => false
      )
    )
      return src;
    URL.revokeObjectURL(src);
    return false;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function missing(f: MusicFile): Promise<boolean> {
  try {
    const res = await request(
      `/arbitrary/resource/status/${coverSrc(f).slice('/arbitrary/'.length)}`,
      20_000
    );
    const status = res.ok
      ? ((await res.json()) as { status?: unknown } | null)?.status
      : null;
    return (
      status === 'NOT_PUBLISHED' ||
      status === 'BLOCKED' ||
      status === 'UNSUPPORTED'
    );
  } catch {
    return false;
  }
}

/** What only passes by while a list is scrolled is not asked for. */
const REST = 120;
let resting = 0;
function soon(): void {
  clearTimeout(resting);
  resting = window.setTimeout(pump, REST);
}

/** Something on screen shows it, until the returned function is called. */
function show(file: MusicFile): () => void {
  const key = fileKey(file);
  let c = covers.get(key);
  if (!c)
    covers.set(
      key,
      (c = {
        file,
        url: null,
        none: false,
        users: 0,
        tries: 0,
        at: 0,
        busy: false,
      })
    );
  else {
    // The last in the list is the first asked for.
    covers.delete(key);
    covers.set(key, c);
  }
  const mine = c;
  if (!mine.users++ && mine.at === Infinity) mine.at = mine.tries = 0;
  soon();
  return () => {
    mine.users--;
    if (covers.size > SPARE * 1.2) tidy();
  };
}

/** The picture's address once it came; null when there is none, or it takes longer than `patience` (ms). */
export function coverCame(
  file: MusicFile,
  patience: number
): Promise<string | null> {
  return new Promise((resolve) => {
    const stop = show(file);
    const c = covers.get(fileKey(file))!;
    const end = () => {
      clearTimeout(late);
      subs.delete(look);
      stop();
      resolve(c.url);
    };
    const look = () => {
      if (c.url || c.none) end();
    };
    const late = window.setTimeout(end, patience);
    subs.add(look);
    look();
  });
}

function tidy(): void {
  for (const [key, c] of covers) {
    if (covers.size <= SPARE) return;
    if (c.users || c.busy) continue;
    if (c.url) URL.revokeObjectURL(c.url);
    covers.delete(key);
  }
}

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
};

/**
 * The picture's address, to put in an <img>; null while it has not come, or when there is none:
 * show a placeholder then. It is asked for only while `visible` (lib/onScreen.ts tells).
 */
export function useCover(
  cover: MusicFile | null | undefined,
  visible: boolean
): string | null {
  const key = cover ? fileKey(cover) : '';
  useEffect(() => {
    const file = cover;
    return file && visible ? show(file) : undefined;
    // One file has one key; the object can be another one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, visible]);
  return useSyncExternalStore(subscribe, () =>
    key ? (covers.get(key)?.url ?? null) : null
  );
}
