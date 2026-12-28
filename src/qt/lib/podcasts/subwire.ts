// The episodes of SubWire among the podcasts. The node lists an episode without saying what it
// plays: that is in its document, which has a picture and is a hundred times as large. But SubWire
// publishes both together, so the publisher's video from the same moment is the one, and the name
// of a sound file says which episode it is of. Only an episode where neither helps is read. What a
// document said is kept, and counts more. Pure, so it can be tested on its own.
import { videoKeyOf } from '../music/videoQueue.ts';
import {
  episodeMark,
  soundMark,
  type SubwireEpisode,
} from '../sources/subwire.ts';

/** What is read of a row of a search. */
export interface FoundRow {
  name: string;
  identifier: string;
  size: number;
  created: number;
  updated?: number;
  metadata?: { title?: string; description?: string };
}

/** What the document of an episode said. */
export interface Learned {
  /** When the episode was last published: another time, and it is to be read again. */
  at: number;
  title: string;
  /** The listing of its file; null: there is nothing that can be played. */
  file: { identifier: string; sound: boolean } | null;
}
/** What is kept of a document that was read; `e`: null for one that has nothing for everybody. */
export const saidIn = (e: SubwireEpisode | null): Omit<Learned, 'at'> => {
  if (!e) return { title: '', file: null };
  const { identifier, sound } = e.media;
  const plays = sound || /^qtube_vid_.+_metadata$/.test(identifier);
  return { title: e.title, file: plays ? { identifier, sound } : null };
};
/** The video that an episode is, by its document; null for only sound, and for one with nothing to play. */
export const videoIn = (e: SubwireEpisode | null): string | null => {
  const { file } = saidIn(e);
  return file && !file.sound ? file.identifier : null;
};

const MINUTE = 60_000;
/** A video with the title of the episode is published within this time of it… */
const SAME_TITLE = 10 * MINUTE;
/** … and one with another title right before it. */
const RIGHT_BEFORE = 35_000;
const RIGHT_AFTER = 3_000;
/** Two searches of one publisher's videos that are so close together are one… */
const TOGETHER = 7 * 24 * 60 * MINUTE;
/** … and there are no more than this many of one publisher, with the longest pauses between them. */
const OF_ONE = 4;

const isThere = (r: FoundRow): boolean => r.size > 64;
/** When it was published, and when it was changed: that can have given it another video. */
const timesOf = (e: FoundRow): number[] =>
  e.updated && e.updated !== e.created ? [e.updated, e.created] : [e.created];
export const stampOf = (e: FoundRow): number => e.updated ?? e.created;
export const keyOfRow = (r: FoundRow): string =>
  videoKeyOf({ name: r.name, metadataId: r.identifier });

export interface Window {
  name: string;
  after: number;
  before: number;
}
/** The times to look for videos of the publishers, the latest first. */
export function windowsOf(episodes: readonly FoundRow[]): Window[] {
  const times = new Map<string, { name: string; at: number[] }>();
  for (const e of episodes) {
    const key = e.name.toLowerCase();
    let of = times.get(key);
    if (!of) times.set(key, (of = { name: e.name, at: [] }));
    of.at.push(...timesOf(e));
  }
  const out: Window[] = [];
  for (const { name, at } of times.values()) {
    at.sort((a, b) => b - a);
    const pause = (i: number) => at[i - 1] - at[i];
    const ends = [...at.keys()]
      .filter((i) => i > 0 && pause(i) >= TOGETHER)
      .sort((a, b) => pause(b) - pause(a))
      .slice(0, OF_ONE - 1)
      .sort((a, b) => a - b);
    let from = 0;
    for (const end of [...ends, at.length]) {
      out.push({
        name,
        after: at[end - 1] - SAME_TITLE,
        before: at[from] + SAME_TITLE,
      });
      from = end;
    }
  }
  return out.sort((a, b) => b.before - a.before);
}

/** Letters and digits of a title. */
const plain = (title: string | undefined): string =>
  (title ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
/** The node cuts a long title short. */
const LONG = 40;
function sameTitle(a: string, b: string): boolean {
  const n = Math.min(a.length, b.length, LONG);
  return a === b ? n > 0 : n >= 8 && a.slice(0, n) === b.slice(0, n);
}

/** The video of an episode among those of its publisher; undefined when it is not sure. */
export function videoOf(
  episode: FoundRow,
  videos: readonly FoundRow[]
): FoundRow | undefined {
  const title = plain(episode.metadata?.title);
  const nearest = (found: readonly FoundRow[], t: number) =>
    found.reduce<FoundRow | undefined>(
      (a, b) =>
        a && Math.abs(t - a.created) <= Math.abs(t - b.created) ? a : b,
      undefined
    );
  const times = timesOf(episode);
  for (const t of times) {
    const found = nearest(
      videos.filter(
        (v) =>
          Math.abs(t - v.created) <= SAME_TITLE &&
          sameTitle(title, plain(v.metadata?.title))
      ),
      t
    );
    if (found) return found;
  }
  for (const t of times) {
    const found = nearest(
      videos.filter(
        (v) => t - v.created >= -RIGHT_AFTER && t - v.created <= RIGHT_BEFORE
      ),
      t
    );
    if (found) return found;
  }
  return undefined;
}

export interface Joined {
  /** The videos that are episodes, with their episode. */
  videos: { episode: FoundRow; video: FoundRow }[];
  /** The same for those whose video was deleted: they are not shown. */
  gone: { episode: FoundRow; video: FoundRow }[];
  /** The episodes of only sound. */
  sounds: FoundRow[];
  /** Their documents are to be read. */
  unsure: FoundRow[];
  /** Their documents said which video it is, and it is not among these. */
  missing: { episode: FoundRow; identifier: string }[];
}

const soundKey = (name: string, mark: string): string =>
  `${name.toLowerCase()}/${mark}`;
/**
 * The sound of each episode, by its soundKey. An episode that was given another one has both, with
 * the same mark: the one before was deleted.
 */
function soundsOf(sounds: readonly FoundRow[]): Map<string, FoundRow> {
  const out = new Map<string, FoundRow>();
  for (const s of sounds) {
    const mark = soundMark(s.identifier);
    if (mark === null || !isThere(s)) continue;
    const key = soundKey(s.name, mark);
    const had = out.get(key);
    if (!had || had.created < s.created) out.set(key, s);
  }
  return out;
}

/** Whether an episode is only sound; `sounds`: at least the ones that have its mark. */
export const isOnlySound = (
  { name, identifier }: { name: string; identifier: string },
  sounds: readonly FoundRow[]
): boolean => soundsOf(sounds).has(soundKey(name, episodeMark(identifier)));

/**
 * What each of these episodes is. `sounds` and `videos`: of their publishers, those that were deleted,
 * too: the episode of one of these has nothing to play any more, or it was given another one. None is
 * in two of the lists.
 */
export function joinEpisodes(
  episodes: readonly FoundRow[],
  sounds: readonly FoundRow[],
  videos: readonly FoundRow[],
  learned: ReadonlyMap<string, Learned>
): Joined {
  const out: Joined = {
    videos: [],
    gone: [],
    sounds: [],
    unsure: [],
    missing: [],
  };
  const soundOf = soundsOf(sounds);
  const deleted = new Set(sounds.filter((s) => !isThere(s)).map(keyOfRow));
  const of = new Map<string, FoundRow[]>();
  const byKey = new Map<string, FoundRow>();
  for (const v of videos) {
    const name = v.name.toLowerCase();
    const some = of.get(name);
    if (some) some.push(v);
    else of.set(name, [v]);
    byKey.set(keyOfRow(v), v);
  }
  const found = new Map<
    string,
    { video: FoundRow; sure: FoundRow | null; guessed: FoundRow[] }
  >();
  const take = (video: FoundRow, episode: FoundRow, sure: boolean) => {
    const key = keyOfRow(video);
    const at = found.get(key) ?? { video, sure: null, guessed: [] };
    found.set(key, at);
    if (sure) at.sure ??= episode;
    else at.guessed.push(episode);
  };
  for (const e of episodes) {
    if (!isThere(e)) continue;
    const hasSound = soundOf.has(soundKey(e.name, episodeMark(e.identifier)));
    const said = learned.get(keyOfRow(e));
    if (said?.at === stampOf(e)) {
      if (!said.file) continue;
      const { identifier, sound } = said.file;
      const itsFile = keyOfRow({ ...e, identifier });
      const titled = e.metadata?.title
        ? e
        : { ...e, metadata: { ...e.metadata, title: said.title } };
      if (sound) {
        if (hasSound || !deleted.has(itsFile)) out.sounds.push(titled);
      } else {
        const video = byKey.get(itsFile);
        if (video) take(video, titled, true);
        else out.missing.push({ episode: e, identifier });
      }
      continue;
    }
    if (hasSound) {
      // (Its row has no title: that is in the document.)
      (e.metadata?.title ? out.sounds : out.unsure).push(e);
      continue;
    }
    const its = of.get(e.name.toLowerCase()) ?? [];
    const video = videoOf(e, its);
    if (!video) out.unsure.push(e);
    else if (isThere(video)) take(video, e, false);
    // Deleted alone, or because the episode was given another one: then its document has that.
    else if (timesOf(e).length > 1 || videoOf(e, its.filter(isThere)))
      out.unsure.push(e);
    else out.gone.push({ episode: e, video });
  }
  for (const { video, sure, guessed } of found.values()) {
    // Two episodes would be the same video: at most one of them is.
    if (!sure && guessed.length > 1) out.unsure.push(...guessed);
    else {
      if (sure) out.unsure.push(...guessed);
      (isThere(video) ? out.videos : out.gone).push({
        episode: sure ?? guessed[0],
        video,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- asking the node

/**
 * What an episode is called in SubWire, where that is not the title of its video, and the line that
 * stands under it there. (An episode of only sound has nothing else.)
 */
export function besideTitle(
  v: { title: string; metadataId: string },
  { identifier, metadata }: FoundRow
): { sourceTitle?: string; sourceAbout?: string } {
  if (v.metadataId === identifier) return {};
  const title = metadata?.title?.trim();
  const about = metadata?.description?.trim();
  return {
    ...(title &&
      !sameTitle(plain(title), plain(v.title)) && { sourceTitle: title }),
    ...(about && { sourceAbout: about }),
  };
}

/** What is kept on this device: the next visit shows it at once. */
export interface KeptEpisodes {
  episodes: FoundRow[];
  sounds: FoundRow[];
  videos: FoundRow[];
  learned: [string, Learned][];
  /** The publishers (small letters), and in which visit their videos were last looked for. */
  looked?: [string, number][];
}

export interface SubwireAsk<R> {
  /** The episodes, those since `after`. */
  episodes(after?: number): Promise<FoundRow[]>;
  sounds(): Promise<FoundRow[]>;
  /** The videos of a publisher, with those that were deleted. */
  videos(
    at: Window | { name: string; identifier: string }
  ): Promise<FoundRow[]>;
  /** What the document of an episode says; null when it did not come. */
  read(episode: FoundRow): Promise<Omit<Learned, 'at'> | null>;
  kept(): Promise<KeptEpisodes | undefined>;
  keep(what: KeptEpisodes): void;
  /** An item of the lists. */
  item(row: FoundRow, episode: FoundRow): R;
}

/** So many documents are read in one visit, and at a time. */
const READ_MAX = 60;
const READ_AT_ONCE = 2;
/** An episode can reach the node some time after it was published. */
const LATE = 2 * 24 * 60 * MINUTE;
const LEARNED_MAX = 1000;
/**
 * The videos of the episodes that are known are looked for again, so that one that was deleted or
 * changed since is not shown as it was: with about so many searches in one visit, those first that
 * were looked for the longest time ago.
 */
const LOOK_AGAIN = 24;

/** The items that SubWire's episodes are: videos of Q-Tube, and episodes of only sound. */
export function subwireItems<R>(ask: SubwireAsk<R>) {
  const episodes = new Map<string, FoundRow>();
  const videos = new Map<string, FoundRow>();
  const learned = new Map<string, Learned>();
  let sounds: readonly FoundRow[] = [];
  /** What was kept is there. */
  let begun = false;
  /** All episodes were asked for in this visit. */
  let whole = false;
  /** The times that are still to be asked for, and the episodes that wait for that. */
  let left: Window[] = [];
  const waiting = new Set<string>();
  /** KeptEpisodes' `looked`, and the publishers whose videos are being looked for. */
  const looked = new Map<string, number>();
  const looking = new Set<string>();
  let running: Promise<boolean> | null = null;
  /** Asked for once in a visit. */
  const asked = new Set<string>();
  let reads = 0;
  const made = new Map<
    string,
    { row: FoundRow; stamp: number; title: string | undefined; item: R }
  >();

  /** An item stays the same object until something in it changes. */
  function itemOf(row: FoundRow, episode: FoundRow): R {
    const key = `${keyOfRow(row)} ${keyOfRow(episode)}`;
    const old = made.get(key);
    if (
      old?.stamp === stampOf(episode) &&
      stampOf(old.row) === stampOf(row) &&
      old.row.size === row.size &&
      old.row.metadata?.title === row.metadata?.title &&
      old.title === episode.metadata?.title
    )
      return old.item;
    const item = ask.item(row, episode);
    const title = episode.metadata?.title;
    made.set(key, { row, stamp: stampOf(episode), title, item });
    return item;
  }
  const add = (to: Map<string, FoundRow>, rows: readonly FoundRow[]) => {
    for (const r of rows) to.set(keyOfRow(r), r);
  };
  function joined() {
    const now = joinEpisodes(
      [...episodes].flatMap(([key, e]) => (waiting.has(key) ? [] : e)),
      sounds,
      [...videos.values()],
      learned
    );
    return {
      ...now,
      items: [
        ...now.videos.map((x) => itemOf(x.video, x.episode)),
        ...now.sounds.map((e) => itemOf(e, e)),
      ],
    };
  }
  function keep() {
    const now = joined();
    ask.keep({
      episodes: [...episodes.values()],
      sounds: [...sounds],
      videos: [...now.videos, ...now.gone].map((x) => x.video),
      learned: [...learned].slice(-LEARNED_MAX),
      looked: [...looked],
    });
  }
  /** The episodes that are there and are no sound: each is a video. */
  function withoutSound(some: readonly FoundRow[]): FoundRow[] {
    const soundOf = soundsOf(sounds);
    return some.filter(
      (e) =>
        isThere(e) && !soundOf.has(soundKey(e.name, episodeMark(e.identifier)))
    );
  }
  /** Those of the known episodes whose videos are looked for again in this visit. */
  function toLookAgain(known: readonly FoundRow[]): FoundRow[] {
    const of = new Map<string, FoundRow[]>();
    for (const e of withoutSound(known)) {
      const name = e.name.toLowerCase();
      const some = of.get(name);
      if (some) some.push(e);
      else of.set(name, [e]);
    }
    const out: FoundRow[] = [];
    let searches = 0;
    for (const [name, some] of [...of].sort(
      ([a], [b]) => (looked.get(a) ?? 0) - (looked.get(b) ?? 0)
    )) {
      searches += windowsOf(some).length;
      if (out.length && searches > LOOK_AGAIN) break;
      out.push(...some);
      looking.add(name);
    }
    return out;
  }
  function learn(episode: FoundRow, said: Omit<Learned, 'at'>) {
    const key = keyOfRow(episode);
    learned.delete(key);
    learned.set(key, { ...said, at: stampOf(episode) });
  }

  /** The videos of the episodes that are new or changed; false when the node left some out. */
  async function lookForVideos(some: readonly FoundRow[]): Promise<boolean> {
    left.push(...windowsOf(withoutSound(some)));
    const now = left;
    const found = await Promise.all(
      now.map((w) => ask.videos(w).catch(() => null))
    );
    for (const rows of found) if (rows) add(videos, rows);
    left = now.filter((_, i) => !found[i]);
    // (An episode is no video that is not known yet, only because the node did not answer.)
    for (const key of waiting) {
      const e = episodes.get(key);
      const waits =
        e &&
        left.some(
          (w) =>
            w.name.toLowerCase() === e.name.toLowerCase() &&
            timesOf(e).some((t) => t > w.after && t < w.before)
        );
      if (!waits) waiting.delete(key);
    }
    return !left.length;
  }
  /** The documents of those that are not known without them. */
  async function readRest(): Promise<boolean> {
    const { unsure, missing } = joined();
    const wanted = missing.filter(({ episode, identifier }) => {
      const key = keyOfRow({ ...episode, identifier });
      return !asked.has(key) && asked.add(key);
    });
    for (const { episode, identifier } of wanted)
      add(
        videos,
        await ask.videos({ name: episode.name, identifier }).catch(() => [])
      );
    const toRead = unsure.filter((e) => {
      const key = `${keyOfRow(e)} ${stampOf(e)}`;
      return !asked.has(key) && reads < READ_MAX && ++reads && asked.add(key);
    });
    for (let i = 0; i < toRead.length; i += READ_AT_ONCE)
      await Promise.all(
        toRead.slice(i, i + READ_AT_ONCE).map(async (e) => {
          const said = await ask.read(e).catch(() => null);
          if (!said) return;
          learn(e, said);
          const { file } = said;
          if (!file || file.sound) return;
          const at = { name: e.name, identifier: file.identifier };
          if (!videos.has(keyOfRow({ ...e, ...at })))
            add(videos, await ask.videos(at).catch(() => []));
        })
      );
    return wanted.length > 0 || toRead.length > 0;
  }

  async function run(
    show: (items: readonly R[]) => void,
    first: Promise<unknown>
  ): Promise<boolean> {
    if (!begun) {
      const kept = await ask.kept().catch(() => undefined);
      begun = true;
      if (kept) {
        add(episodes, kept.episodes);
        add(videos, kept.videos);
        sounds = kept.sounds;
        for (const [key, x] of kept.learned) learned.set(key, x);
        for (const [name, visit] of kept.looked ?? []) looked.set(name, visit);
        if (episodes.size) show(joined().items);
      }
    }
    await first;
    const newest = Math.max(0, ...[...episodes.values()].map((e) => e.created));
    const [some, files] = await Promise.all([
      ask.episodes(whole ? newest - LATE : undefined),
      ask.sounds(),
    ]);
    sounds = files;
    const isKnown = (r: FoundRow) => {
      const old = episodes.get(keyOfRow(r));
      return old !== undefined && stampOf(old) === stampOf(r);
    };
    const changed = some.filter((r) => !isKnown(r));
    // The first time they are all of them. Those that were kept can have been changed or deleted since.
    const look = whole
      ? changed
      : [...changed, ...toLookAgain(some.filter(isKnown))];
    if (!whole) episodes.clear();
    whole = true;
    add(episodes, some);
    for (const e of changed) waiting.add(keyOfRow(e));
    const all = await lookForVideos(look);
    show(joined().items);
    if (!all) return false;
    const visit = Math.max(0, ...looked.values()) + 1;
    for (const name of looking) looked.set(name, visit);
    looking.clear();
    if (await readRest()) show(joined().items);
    if (look.length) keep();
    return true;
  }

  return {
    /**
     * Shows what is kept, and once `first` is done asks for what is new and shows that. False when
     * the node left some out. One at a time.
     */
    refresh: (
      show: (items: readonly R[]) => void,
      first: Promise<unknown> = Promise.resolve()
    ): Promise<boolean> =>
      (running ??= run(show, first).finally(() => {
        running = null;
      })),
    /** The document of an episode was read for its page. */
    learn(
      episode: { name: string; identifier: string },
      said: Omit<Learned, 'at'>,
      show: (items: readonly R[]) => void
    ): void {
      const row = episodes.get(
        videoKeyOf({ name: episode.name, metadataId: episode.identifier })
      );
      if (!row || learned.get(keyOfRow(row))?.at === stampOf(row)) return;
      const was = joined().items;
      learn(row, said);
      const now = joined().items;
      if (was.length !== now.length || was.some((x, i) => x !== now[i]))
        show(now);
      keep();
    },
  };
}

/** A page that waits for them does so for this long after its first rows. */
const WAITED_FOR = 4000;
/** After a node that did not answer. */
const AGAIN = 15_000;
const TRIES = 3;
/**
 * Asks (subwireItems' `refresh`) until the node gave all of them, a few times. `late`: they are not
 * here yet after a moment, or the node did not answer. No page is to wait for them any longer; they
 * still come in when they are there.
 */
export async function askUntilWhole(
  ask: (first?: Promise<unknown>) => Promise<boolean>,
  first: Promise<unknown>,
  late: () => void,
  { wait = WAITED_FOR, again = AGAIN, tries = TRIES } = {}
): Promise<void> {
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  void first.then(() => pause(wait)).then(late);
  for (let i = 0; i < tries; i += 1) {
    if (i) await pause(again);
    if (await ask(i ? undefined : first).catch(() => false)) return;
    late();
  }
}
