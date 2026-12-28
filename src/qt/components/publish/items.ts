// The publish window's state: the picked videos and what the user chose for each.
import {
  filedAs,
  filedAsKind,
  filedFrom,
  filedKind,
  kindOf,
  oldChoice,
  pickedGenres,
  type Filed,
  type VideoKind,
} from '../../lib/genres';
import type { WatchNextRef } from '../../lib/metaDoc';
import {
  cut,
  newVideoKeys,
  TITLE_MAX,
  titleFromFileName,
  VIDEO_BASE,
  slugOf,
  type VideoKeys,
} from '../../lib/publishVideo';
import { withFooterLink, linkOf } from '../../lib/videoLinks';
import type { CarriedVideo, PublishForms } from './kindChange';
import { bestFrame, type Frame } from './media';
import { titleFromTags } from './songTitle.ts';
import { isSongFile, type SongInfo } from './songVideo';

export interface Item {
  key: string;
  /** The same for all that were picked at once. */
  pick: string;
  file: File;
  title: string;
  description: string;
  /** waiting → checking → reading → ready, or failed when it cannot be published. */
  phase: 'waiting' | 'checking' | 'reading' | 'ready' | 'failed';
  /** Reading progress, 0..1. */
  progress: number;
  /** Why it cannot be published. */
  problem: string | null;
  /** Something the user should know, but it can still be published. */
  warning: string | null;
  duration: number;
  frames: Frame[];
  /** A picture the user picked, or a moment taken from the video. */
  custom: { cover: string; extract: string | null } | null;
  /** The chosen thumbnail (one of the frames or `custom`). A song without one gets a card with its title. */
  cover: string | null;
  /** What was read of a song: it is published as a video with its cover as the picture (songMaker.ts). */
  song: SongInfo | null;
  /** The cover in a song's file. */
  ownCover: string | null;
  /** Why no video could be made of a song. Publish tries it again. */
  trouble: string | null;
  /** Its random id and code, drawn when it is added: its listing key is known before it is published. */
  keys: VideoKeys;
  /** Up to two listings that play after it (any channel's, or another video of this publish). */
  watchNext: WatchNextRef[];
  /** A link written as the last line of its description (lib/videoLinks), as typed. */
  link: string;
}

export type SongItem = Item & { song: SongInfo };

/** Also before it is read. */
export const isSong = (it: Item): boolean => isSongFile(it.file);
export const isReadSong = (it: Item): it is SongItem => it.song !== null;

export type ItemAction =
  | { type: 'add'; items: Item[] }
  | { type: 'update'; key: string; patch: Partial<Item> }
  /** Reading finished. `cover` is the automatic pick, unless a picture was set for all videos. */
  | {
      type: 'ready';
      key: string;
      duration: number;
      frames: Frame[];
      cover: string | null;
      warning: string | null;
    }
  /** The same for a song: `cover` is the one in its file. */
  | { type: 'song'; key: string; song: SongInfo; cover: string | null }
  | { type: 'remove'; key: string }
  | { type: 'watchNext'; key: string; value: WatchNextRef[] }
  | { type: 'coverAll'; custom: NonNullable<Item['custom']> }
  | { type: 'linkAll'; link: string }
  | { type: 'reset' };

let seq = 0;

/** Nothing in the file to take a thumbnail from, and none chosen yet. */
export const needsPicture = (it: Item): boolean =>
  it.phase === 'ready' && !it.frames.length && !it.cover && !it.song;

export function newItem(file: File): Item {
  return {
    key: `v${++seq}`,
    pick: '',
    file,
    title: titleFromFileName(file.name),
    description: '',
    phase: 'waiting',
    progress: 0,
    problem: null,
    warning: null,
    duration: 0,
    frames: [],
    custom: null,
    cover: null,
    song: null,
    ownCover: null,
    trouble: null,
    keys: newVideoKeys(titleFromFileName(file.name)),
    watchNext: [],
    link: '',
  };
}

/**
 * The listing key the item will be published under by `name`: its slug follows the title until
 * the first publish fixes it (`fixed`), its id is drawn when it was added.
 */
export function itemListingKey(
  item: Item,
  name: string,
  fixed?: VideoKeys
): WatchNextRef {
  const identifier =
    fixed?.identifier ??
    `${VIDEO_BASE}${slugOf(item.title.replace(/[\r\n]+/g, '').trim())}_${item.keys.id}`;
  return { service: 'DOCUMENT', name, identifier: `${identifier}_metadata` };
}

/** The item a pick names, when it is one of this publish (matched by the id it was drawn with). */
export function localItemOf(
  items: Item[],
  pick: WatchNextRef
): Item | undefined {
  return items.find(
    (i) =>
      pick.identifier.startsWith(VIDEO_BASE) &&
      pick.identifier.endsWith(`_${i.keys.id}_metadata`)
  );
}

/**
 * Songs of one album that were picked at once, by their numbers on it: a file window or a drop hands
 * them over in an order of its own, and a playlist takes them as they stand here. The rest stay put.
 */
function byTrack(items: Item[]): Item[] {
  const albums = new Map<string, Item[]>();
  for (const it of items) {
    if (!it.song?.album || !it.song.track) continue;
    const album = `${it.pick}/${it.song.album.toLowerCase()}`;
    const songs = albums.get(album);
    if (songs) songs.push(it);
    else albums.set(album, [it]);
  }
  const at = new Map<Item, Item>();
  for (const was of albums.values()) {
    const now = [...was].sort((a, b) => a.song!.track! - b.song!.track!);
    was.forEach((it, i) => at.set(it, now[i]));
  }
  return items.map((it) => at.get(it) ?? it);
}

export function itemsReducer(items: Item[], a: ItemAction): Item[] {
  switch (a.type) {
    case 'add':
      return [
        ...items,
        ...a.items.map((it) => ({ ...it, pick: a.items[0].key })),
      ];
    case 'update':
      return items.map((it) => (it.key === a.key ? { ...it, ...a.patch } : it));
    case 'ready':
      // "Use for all videos" may have set a picture while this file was still being read.
      return items.map((it) =>
        it.key === a.key
          ? {
              ...it,
              phase: 'ready',
              progress: 1,
              duration: a.duration,
              frames: a.frames,
              cover: it.custom ? it.custom.cover : a.cover,
              warning: a.warning,
            }
          : it
      );
    case 'song':
      return byTrack(
        items.map((it) =>
          it.key === a.key
            ? {
                ...it,
                phase: 'ready',
                progress: 1,
                duration: a.song.duration,
                song: a.song,
                ownCover: a.cover,
                cover: it.custom ? it.custom.cover : a.cover,
                // Its name can have been typed while the file was read.
                title:
                  it.title === titleFromFileName(it.file.name)
                    ? cut(titleFromTags(a.song) ?? it.title, TITLE_MAX)
                    : it.title,
              }
            : it
        )
      );
    case 'remove': {
      // Picks of the removed video go with it.
      const gone = items.find((it) => it.key === a.key);
      const tail = gone ? `_${gone.keys.id}_metadata` : null;
      return items
        .filter((it) => it.key !== a.key)
        .map((it) =>
          tail && it.watchNext.some((p) => p.identifier.endsWith(tail))
            ? {
                ...it,
                watchNext: it.watchNext.filter(
                  (p) => !p.identifier.endsWith(tail)
                ),
              }
            : it
        );
    }
    case 'watchNext':
      return items.map((it) =>
        it.key === a.key ? { ...it, watchNext: a.value } : it
      );
    case 'coverAll':
      return items.map((it) =>
        it.phase === 'failed'
          ? it
          : {
              ...it,
              // The song whose own cover it is has it among its choices already.
              custom: it.ownCover === a.custom.cover ? it.custom : a.custom,
              cover: a.custom.cover,
            }
      );
    case 'linkAll':
      return items.map((it) =>
        it.phase === 'failed' ? it : { ...it, link: a.link }
      );
    case 'reset':
      return [];
  }
}

/** The description as it is published: the link is its last line. */
const written = (it: Item) => withFooterLink(it.description, linkOf(it.link));

/** The picked videos as the other kinds of window take them. */
export const carriedVideos = (items: Item[]): CarriedVideo[] =>
  items
    .filter((it) => it.phase !== 'failed')
    .map((it) => ({
      file: it.file,
      title: it.title,
      description: written(it),
      cover: it.cover,
      song: isSong(it),
      made: {
        title: it.title === titleFromFileName(it.file.name),
        cover: !it.custom && it.cover === bestFrame(it.frames)?.cover,
      },
    }));

/** The videos of a window that was a movie or a series before: read ones stay read, what was typed since is taken over. */
export function itemsOf(forms: PublishForms | null | undefined): Item[] {
  const list = (forms?.videos ?? []).map((v) => {
    const known = forms?.video?.items.find((it) => it.file === v.file);
    const it = known ?? newItem(v.file);
    const said = known ? v.description === written(known) : !v.description;
    return {
      ...it,
      ...(it.phase === 'ready'
        ? {}
        : { phase: 'waiting' as const, progress: 0 }),
      title: v.title || it.title,
      ...(said ? {} : { description: v.description, link: '' }),
    };
  });
  // One taken out meanwhile no longer plays next after another.
  const gone = (forms?.video?.items ?? [])
    .filter((it) => !list.some((x) => x.key === it.key))
    .map((it) => `_${it.keys.id}_metadata`);
  const isGone = (p: { identifier: string }) =>
    gone.some((g) => p.identifier.endsWith(g));
  return list.map((it) =>
    it.watchNext.some(isGone)
      ? { ...it, watchNext: it.watchNext.filter((p) => !isGone(p)) }
      : it
  );
}

/** Video files and songs from a drop or a file picker; the rest are left out. */
export function videoFiles(list: FileList | File[] | null | undefined): {
  videos: File[];
  skipped: number;
} {
  const all = Array.from(list ?? []);
  const videos = all.filter(
    (f) =>
      isSongFile(f) ||
      f.type.startsWith('video/') ||
      /\.(mp4|m4v|webm|ogv|ogg|mov|mkv)$/i.test(f.name)
  );
  return { videos, skipped: all.length - videos.length };
}

/**
 * The last categories, kept on this device for the next publish: for each kind of video its own (the
 * name is the app's active name). Those of Video have the key all of them had before.
 */
const prefsKey = (kind: VideoKind) =>
  kind === 'video' ? 'qt.publish' : `qt.publish.${kind}`;

export function loadPrefs(kind: VideoKind): Filed {
  for (const key of [prefsKey(kind), prefsKey('video')])
    try {
      const kept = localStorage.getItem(key);
      const p = kept ? filedFrom(JSON.parse(kept) as object) : null;
      if (!p) continue;
      // Movies and series have windows of their own now, and so have Music and podcasts.
      if (kind === 'video' && kindOf(p.category) !== 'video')
        return filedAsKind(p, kind);
      if (filedKind(p) !== kind) continue;
      // One from before that is two categories now stays, for the form to ask which.
      return oldChoice(p) ? p : filedAs(kind, pickedGenres(p));
    } catch {
      /* storage unavailable, or not ours */
    }
  return filedAs(kind, []);
}

export function savePrefs(kind: VideoKind, p: Filed): void {
  try {
    localStorage.setItem(prefsKey(kind), JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}
