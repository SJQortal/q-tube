// Which shares the picked files make on Q-Share: one for each album, one for each file, or one with
// all of them; and what each is called until somebody types a name. Pure: scripts/test-qshare.mjs.
import type { VideoKind } from '../../lib/genres.ts';

export type ShareMode = 'album' | 'each' | 'all';

/** What is looked at of a picked file (items.ts). */
export interface Shared {
  key: string;
  title: string;
  /** The folder it was picked with, when a whole one was. */
  folder: string | null;
  song: {
    artist: string | null;
    album: string | null;
    track: number | null;
    year: number | null;
  } | null;
}

export interface ShareGroup<T extends Shared = Shared> {
  /** The same for as long as the window is open: a typed title goes by it. */
  key: string;
  items: T[];
  /** Its title until one is typed; empty when nothing says what it could be. */
  title: string;
  album: boolean;
}

const same = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

/** The value all of them have; null when they differ, or one has none. */
function common<V extends string | number>(
  values: readonly (V | null | undefined)[]
): V | null {
  const [first] = values;
  if (first === null || first === undefined || first === '') return null;
  return values.every((v) =>
    typeof v === 'string' && typeof first === 'string'
      ? same(v, first)
      : v === first
  )
    ? first
    : null;
}

const artistsOf = (items: readonly Shared[]): Set<string> =>
  new Set(items.flatMap((i) => i.song?.artist?.toLowerCase() ?? []));

/**
 * Two folders with an album of the same name in each hold two albums ("Greatest Hits") when they
 * have no artist in common and both have a first track, or a second one. The discs of one album
 * do not.
 */
function byFolder<T extends Shared>(items: T[]): T[][] {
  const folders = new Map<string | null, T[]>();
  for (const it of items)
    folders.set(it.folder, [...(folders.get(it.folder) ?? []), it]);
  const out: T[][] = [];
  for (const own of folders.values()) {
    const artists = artistsOf(own);
    const tracks = new Set(own.map((i) => i.song?.track ?? null));
    const home = out.find(
      (o) =>
        [...artistsOf(o)].some((a) => artists.has(a)) ||
        !o.some((i) => i.song?.track && tracks.has(i.song.track))
    );
    if (home) home.push(...own);
    else out.push([...own]);
  }
  return out;
}

/** "Harbor Lane - Slow River (1998)": Music reads the artist and the year out of it. */
function albumTitle(name: string, items: readonly Shared[]): string {
  const artist = common(items.map((i) => i.song?.artist));
  const year = common(items.map((i) => i.song?.year));
  const by =
    artist && !name.toLowerCase().includes(artist.toLowerCase())
      ? `${artist} - ${name}`
      : name;
  return year && !/\(\d{4}\)/.test(by) ? `${by} (${year})` : by;
}

/** By their tags, else by the folder they came in; those with neither together, at the end. */
function albumsOf<T extends Shared>(items: readonly T[]): ShareGroup<T>[] {
  const named = new Map<string, { name: string; items: T[] }>();
  const loose: T[] = [];
  for (const it of items) {
    const name = (it.song && (it.song.album ?? it.folder))?.trim();
    if (!name) {
      loose.push(it);
      continue;
    }
    const known = named.get(name.toLowerCase());
    if (known) known.items.push(it);
    else named.set(name.toLowerCase(), { name, items: [it] });
  }
  const albums = [...named].flatMap(([key, { name, items: all }]) =>
    byFolder(all).map((own, i) => ({
      key: `album:${key}${i ? `:${i}` : ''}`,
      items: own,
      title: albumTitle(name, own),
      album: true,
    }))
  );
  return loose.length
    ? [
        ...albums,
        {
          key: 'loose',
          items: loose,
          title:
            loose.length === 1
              ? loose[0].title
              : (common(loose.map((i) => i.song?.artist)) ?? ''),
          album: false,
        },
      ]
    : albums;
}

/** What there is to choose from, the usual one first; none when it makes no difference. */
export function shareModes(
  kind: VideoKind,
  items: readonly Shared[]
): ShareMode[] {
  if (items.length < 2) return [];
  if (kind === 'music') {
    const albums = albumsOf(items);
    if (albums.some((a) => a.album))
      return albums.length > 1 ? ['album', 'all'] : [];
    return ['all', 'each'];
  }
  return ['each', 'all'];
}

export function shareGroups<T extends Shared>(
  kind: VideoKind,
  items: readonly T[],
  chosen: ShareMode | null
): ShareGroup<T>[] {
  if (!items.length) return [];
  const modes = shareModes(kind, items);
  const mode =
    chosen && modes.includes(chosen)
      ? chosen
      : (modes[0] ?? (kind === 'music' ? 'album' : 'each'));
  if (mode === 'album') return albumsOf(items);
  if (mode === 'each')
    return items.map((it) => ({
      key: `each:${it.key}`,
      items: [it],
      title: it.title.trim(),
      album: false,
    }));
  return [
    { key: 'all', items: [...items], title: seriesName(kind, items), album: false },
  ];
}

/** A name for all of them together: their artist, or the podcast they are episodes of. */
export function seriesName(kind: VideoKind, items: readonly Shared[]): string {
  const of = (what: 'artist' | 'album') =>
    common(items.map((i) => i.song?.[what]));
  const folder = common(items.map((i) => i.folder));
  return (
    (kind === 'music'
      ? (of('artist') ?? of('album') ?? folder)
      : kind === 'podcast'
        ? (of('album') ?? of('artist') ?? folder)
        : folder) ?? ''
  );
}

/**
 * The numbers the files of an album get in front of their names: those of its tracks when each has
 * one of its own, their places when it has several discs, and none when some have no number.
 */
export function trackNumbers(items: readonly Shared[]): (string | null)[] {
  const tracks = items.map((i) => i.song?.track ?? null);
  if (items.length < 2 || tracks.some((n) => n === null))
    return items.map(() => null);
  const discs = new Set(tracks.map((n) => Math.floor(n! / 1000)));
  const own = tracks.map((n) => n! % 1000);
  const numbers =
    discs.size === 1 && new Set(own).size === own.length
      ? own
      : items.map((_, i) => i + 1);
  const width = Math.max(2, String(Math.max(...numbers)).length);
  return numbers.map((n) => String(n).padStart(width, '0'));
}
