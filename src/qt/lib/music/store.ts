// The lists Music is made of, read whole from the node in the background and kept on this device,
// so that they show at once the next time. Whole, because the node does not say which rows were
// changed or deleted since. A node that does not answer leaves the last list as it is.
import { create } from 'zustand';
import {
  atMost,
  detailsOf,
  getText,
  enc,
  idb,
  search,
  type Lane,
  type SearchRow,
} from '../core';
import { isGoneText } from '../goneRules';
import { ownNode } from '../missingDetails';
import { stampOf } from './keys.ts';
import {
  albumFromRow,
  albumTracks,
  EARBUMP_PREFIX,
  QMUSIC_PREFIX,
  QSHARE_MUSIC,
  QSHARE_PREFIX,
  readGenreList,
  songFromRow,
} from './parse.ts';
import type { Album, AlbumTracks, Song, SongSource } from './types.ts';

/** Raised when songs are read differently: what an older version kept is then read again. */
const VERSION = 2;
const LISTS = 'music-lists-v1';
const ALBUMS = 'music-albums-v1';
const SOURCES: readonly SongSource[] = ['earbump', 'qmusic', 'qshare'];

/** More rows than this are not read: far above what there is. */
const ROWS_MAX = 20_000;
/** An open page reads the lists again after this, */
const FRESH = 5 * 60_000;
/** and this long after the node did not answer. */
const RETRY = 20_000;
/** Rows turned into songs before the page gets its turn. */
const BATCH = 250;

/** Details the list came without are asked for one by one: this many at once, */
const AT_ONCE = 3;
/** at most this many at a time where the node is not on this computer, */
const ELSEWHERE_MAX = 60;
/** not on after this many without an answer in a row, */
const GIVE_UP = 8;
/** and those without any not again before this. */
const NONE_FOR = 30 * 24 * 3600_000;

/** A share's document is small, also with a thousand files. */
const DOC_MAX = 3_000_000;
const DOC_MS = 45_000;

interface Lists {
  earbump: readonly Song[];
  qmusic: readonly Song[];
  qshare: readonly Album[];
}

interface Kept extends Lists {
  v: number;
  /** When each was read; 0 or missing: never. */
  at: Partial<Record<SongSource, number>>;
  /** Songs the node had no details of either, and when it was asked. */
  none: Record<string, number>;
}

export interface MusicState extends Lists {
  /** What is kept on this device was looked at. */
  opened: boolean;
  /** Being read from the node now. */
  reading: boolean;
  /** When each was read. */
  at: Kept['at'];
  /** Those the node did not give the last time. */
  failed: readonly SongSource[];
  /** The documents of albums read so far, by album key. */
  read: ReadonlyMap<string, AlbumTracks>;
}

export const useMusicLists = create<MusicState>(() => ({
  earbump: [],
  qmusic: [],
  qshare: [],
  opened: false,
  reading: false,
  at: {},
  failed: [],
  read: new Map(),
}));

const state = useMusicLists.getState;
let none: Kept['none'] = {};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- kept on this device

const keep = () => {
  const { earbump, qmusic, qshare, at } = state();
  return idb.set(LISTS, {
    v: VERSION,
    earbump,
    qmusic,
    qshare,
    at,
    none,
  } satisfies Kept);
};

let opening: Promise<void> | null = null;
/** Brings in what an earlier visit kept. */
const open = (): Promise<void> =>
  (opening ??= (async () => {
    const [lists, read] = await Promise.all([
      idb.get<Kept>(LISTS),
      idb.get<{ v: number; read: Map<string, AlbumTracks> }>(ALBUMS),
    ]);
    const fits =
      lists?.v === VERSION &&
      Array.isArray(lists.earbump) &&
      Array.isArray(lists.qmusic) &&
      Array.isArray(lists.qshare);
    if (fits) none = lists.none ?? {};
    useMusicLists.setState({
      ...(fits
        ? {
            earbump: lists.earbump,
            qmusic: lists.qmusic,
            qshare: lists.qshare,
            at: lists.at ?? {},
          }
        : {}),
      ...(read?.v === VERSION && read.read instanceof Map
        ? { read: new Map([...read.read, ...state().read]) }
        : {}),
      opened: true,
    });
  })());

// ---------------------------------------------------------------- the whole lists

/** A list the node has right after its start, or while its search is being made, is empty. */
function whole(rows: SearchRow[], had: number): SearchRow[] {
  if (!rows.length && had) throw new Error('The node lists nothing yet.');
  return rows;
}

async function readSongs(source: 'earbump' | 'qmusic'): Promise<void> {
  const had = state()[source];
  const [rows, older] = await Promise.all([
    search(
      {
        service: 'AUDIO',
        identifier: source === 'earbump' ? EARBUMP_PREFIX : QMUSIC_PREFIX,
        prefix: true,
        includemetadata: true,
        includestatus: true,
        reverse: true,
        limit: ROWS_MAX,
      },
      { lane: 'background' }
    ),
    source === 'earbump'
      ? import('./earbumpGenres').then((m) => readGenreList(m.EARBUMP_GENRES))
      : undefined,
  ]);
  whole(rows, had.length);
  const before = new Map(had.map((s) => [s.key, s]));
  const songs: Song[] = [];
  let made = 0;
  for (const r of rows) {
    const was = before.get(`AUDIO/${r?.name}/${r?.identifier}`);
    let song: Song | null;
    // Read already, also when its details came one by one and the list still has none.
    if (
      was &&
      !was.bare &&
      stampOf(was) === stampOf(r) &&
      was.size === r.size
    ) {
      const status = (r as { status?: { status?: string } }).status?.status;
      const onNode = status === 'READY' || status === 'DOWNLOADED';
      song =
        status === 'BLOCKED'
          ? null
          : onNode === Boolean(was.onNode)
            ? was
            : { ...was, onNode };
    } else {
      song = safely(() => songFromRow(r, source, older));
      if (++made % BATCH === 0) await pause(0);
    }
    if (song) songs.push(song);
  }
  put(source, songs);
}

async function readAlbums(): Promise<void> {
  const rows = await search(
    {
      service: 'DOCUMENT',
      identifier: QSHARE_PREFIX,
      keywords: QSHARE_MUSIC,
      includemetadata: true,
      reverse: true,
      limit: ROWS_MAX,
    },
    { lane: 'background' }
  );
  whole(rows, state().qshare.length);
  put(
    'qshare',
    rows.map((r) => safely(() => albumFromRow(r))).filter((a) => a !== null)
  );
}

/** One row nobody thought of never takes the list with it. */
function safely<T>(make: () => T | null): T | null {
  try {
    return make();
  } catch {
    return null;
  }
}

/** Into use; the same list again changes nothing on screen. */
function put(source: SongSource, list: readonly (Song | Album)[]): void {
  const had: readonly (Song | Album)[] = state()[source];
  const same =
    had.length === list.length &&
    list.every(
      (x, i) =>
        x === had[i] ||
        (source === 'qshare' &&
          x.key === had[i].key &&
          stampOf(x) === stampOf(had[i]))
    );
  useMusicLists.setState((s) => ({
    ...(same ? {} : { [source]: list }),
    at: { ...s.at, [source]: Date.now() },
  }));
}

let running: Promise<void> | null = null;
/** Reads all lists again. Never fails: `failed` says which of them did not come. */
export const refreshMusic = (): Promise<void> =>
  (running ??= (async () => {
    await open();
    useMusicLists.setState({ reading: true });
    const jobs = await Promise.allSettled([
      readSongs('earbump'),
      readSongs('qmusic'),
      readAlbums(),
    ]);
    const failed = SOURCES.filter((_, i) => jobs[i].status === 'rejected');
    useMusicLists.setState({ reading: false, failed });
    if (failed.length < SOURCES.length) await keep();
  })().finally(() => {
    running = null;
    void fillIn();
  }));

const isFresh = (): boolean =>
  SOURCES.every((s) => Math.abs(Date.now() - (state().at[s] ?? 0)) < FRESH);

let users = 0;
let timer = 0;
async function look(): Promise<void> {
  clearTimeout(timer);
  await open();
  if (!document.hidden) {
    if (!isFresh()) await refreshMusic();
    // Read a moment ago, before the app was opened again: what was missing then still is.
    else if (Math.abs(Date.now() - filledAt) >= FRESH) void fillIn();
  }
  clearTimeout(timer);
  if (users)
    timer = window.setTimeout(
      () => void look(),
      state().failed.length ? RETRY : FRESH
    );
}
/** While a page of Music is open: shows what is kept at once and reads the lists again as they age. Returns its stop. */
export function followMusic(): () => void {
  if (!users++) void look();
  return () => {
    if (!--users) clearTimeout(timer);
  };
}

// ---------------------------------------------------------------- songs listed without details

let filling = false;
let filledAt = 0;
/** Titles and artists the node's list left out (../missingDetails.ts), read from the songs themselves. */
async function fillIn(): Promise<void> {
  if (filling) return;
  filling = true;
  filledAt = Date.now();
  try {
    const due = [...state().qmusic, ...state().earbump].filter(
      (s) => s.bare && !(Math.abs(Date.now() - (none[s.key] ?? 0)) < NONE_FOR)
    );
    const songs = ownNode ? due : due.slice(0, ELSEWHERE_MAX);
    if (!songs.length) return;
    const older = await import('./earbumpGenres').then((m) =>
      readGenreList(m.EARBUMP_GENRES)
    );
    const found = new Map<string, Song | null>();
    let next = 0;
    let silent = 0;
    const show = () => {
      const now = (list: readonly Song[]) =>
        list.flatMap((s) =>
          s.bare && found.has(s.key) ? (found.get(s.key) ?? []) : s
        );
      if (found.size)
        useMusicLists.setState((s) => ({
          earbump: now(s.earbump),
          qmusic: now(s.qmusic),
        }));
      found.clear();
    };
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (next < songs.length && silent < GIVE_UP) {
          const s = songs[next++];
          try {
            const metadata = await detailsOf(s, 'background');
            silent = 0;
            const row = {
              ...s,
              metadata: metadata ?? undefined,
              status: s.onNode ? 'READY' : undefined,
            } as SearchRow;
            const song =
              metadata?.title || metadata?.description
                ? safely(() =>
                    songFromRow(row, s.source as 'earbump' | 'qmusic', older)
                  )
                : null;
            if (song && !song.bare) found.set(s.key, song);
            else none[s.key] = Date.now();
          } catch {
            silent++;
          }
          if (found.size >= 60) show();
        }
      })
    );
    show();
    await keep();
  } finally {
    filling = false;
  }
}

// ---------------------------------------------------------------- the documents of albums

let albumTimer = 0;
const fresh = new Map<string, AlbumTracks>();
/** Everything in Music is put together again with them, which takes a moment: not more often than this. */
const TOGETHER_MS = 2500;
/** Several come at once while a page of albums is looked at: into use, and kept, together. */
function bringIn(key: string, doc: AlbumTracks): void {
  fresh.set(key, doc);
  albumTimer ||= window.setTimeout(() => {
    albumTimer = 0;
    const read = new Map([...state().read, ...fresh]);
    fresh.clear();
    const { qshare, at } = state();
    // Shares that are gone from the list go here too.
    if (at.qshare) {
      const listed = new Set(qshare.map((a) => a.key));
      for (const k of read.keys()) if (!listed.has(k)) read.delete(k);
    }
    useMusicLists.setState({ read });
    void idb.set(ALBUMS, { v: VERSION, read });
  }, TOGETHER_MS);
}

/** An album's tracks and cover, from its document. Rejects when the node does not have it (yet). */
export async function readAlbum(
  album: Album,
  lane?: Lane
): Promise<AlbumTracks> {
  await atMost(1500, open());
  const had = state().read.get(album.key) ?? fresh.get(album.key);
  if (had && had.stamp === stampOf(album)) return had;
  const text = await getText(
    `/arbitrary/DOCUMENT/${enc(album.name)}/${enc(album.identifier)}`,
    DOC_MS,
    lane
  );
  if (text === null || text.length > DOC_MAX)
    throw new Error('The node does not have this album yet.');
  const nothing: AlbumTracks = {
    stamp: stampOf(album),
    title: album.title,
    tracks: [],
    cover: null,
    description: '',
    others: 0,
  };
  const doc = isGoneText(text)
    ? nothing
    : (albumTracks(JSON.parse(text), album) ?? nothing);
  bringIn(album.key, doc);
  return doc;
}
