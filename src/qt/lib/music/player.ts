// The music player: one <audio> element for the whole app (components/music/MusicPlayer.tsx puts
// it on the page once), and the queue it plays. Its own, apart from the video player
// (lib/playerHost.ts): songs have no page, no history of videos and no saved places, and play at
// their own speed. One of the two sounds at a time.
//
// A song the node does not have yet takes it a while to fetch, half a minute or more. The song is
// asked for at once all the same: a node that hands on what it has while it fetches the rest plays
// it as soon as it can. One that answers with an error meanwhile is asked how far it is, and the
// song again once it has more. A song that gives nothing for a minute, or that cannot be had, is
// skipped, and the player says so. The next song is fetched meanwhile, and waits loaded in a second
// element, so that it follows at once.
//
// A music video (videoSong.ts) is a song like any other here: its sound plays. Only which file that
// is has to be read first (videoFile.ts).
import { create } from 'zustand';
import { idb } from '../core';
import { hiddenNamesNow } from '../hidden';
import { hiddenKeys, isHiddenName } from '../hiddenNames.ts';
import { msg, t, tn, tr } from '../i18n.ts';
import { claimMediaKeys, type MediaClaim } from '../mediaKeys';
import { navigate } from '../router';
import { startParam } from '../startAt';
import {
  close as closeVideo,
  holdBack,
  livePlayer,
  usePlayerHost,
} from '../playerHost';
import { getAhead } from '../ahead';
import { nodeStreams } from '../nodeStreams';
import { poster, status } from '../service';
import { LS, toast, useSettings } from '../store';
import { askAgainIn, canStart } from '../streaming.ts';
import { noteStatus } from '../useStartWait';
import { heardNext, heardStart, type HeardVolume } from '../volume.ts';
import type { ResourceStatus } from '../types';
import { coverSrc } from './covers';
import { notePlayed, noteSongPlace, songPlace } from './kept';
import { musicVideoPath } from './paths';
import {
  atItem,
  comingUp,
  emptyQueue,
  fromKept,
  itemNow,
  queueOf,
  songNow,
  stepBack,
  stepOn,
  toKeep,
  withLast,
  withMoved,
  withNext,
  without,
  withoutNext,
  withRound,
  withShuffle,
  type Queue,
  type Repeat,
} from './queue.ts';
import { artistLabel, songSrc } from './song';
import type { Song } from './types.ts';
import { findFile, isGuess, isToFind, songFile, songSize } from './videoFile';
import { isVideoSong, videoOfSong } from './videoSong.ts';

export interface MusicPlayer {
  queue: Queue;
  /** It plays, or will as soon as it can: what the play button shows. */
  on: boolean;
  /** It is to play, and nothing is heard yet: the song is being fetched. */
  getting: boolean;
  /** How much of the song the node has (0-100), while it is fetched; null when not known. */
  percent: number | null;
  /** Why it stopped by itself, in English: tr() shows it. Play tries again. */
  problem: string | null;
  /** A video or a Rev took over: on a video's page the bar stays away until the music plays again. */
  gaveWay: boolean;
  volume: number;
  muted: boolean;
  /** The Now playing view is open. */
  open: boolean;
}

/** Shuffle, repeat and the volume, kept on the device. */
const PREFS = 'qt.music';
const QUEUE = 'music-queue-v1';
/** Where the song that plays was left, for the next start of the app. */
const PLACE = 'qt.music.place';

interface Prefs {
  volume: number;
  muted: boolean;
  heard: number;
  shuffle: boolean;
  repeat: Repeat;
}
function readPrefs(): Prefs {
  const read = (key: string): Record<string, unknown> => {
    try {
      const v: unknown = JSON.parse(LS.get(key) || '{}');
      return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  const own = read(PREFS);
  // At first as loud as the videos.
  const p =
    typeof own.volume === 'number' ? own : { ...read('qt.player'), ...own };
  const volume =
    typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1
      ? p.volume
      : 1;
  return {
    volume,
    muted: p.muted === true || volume === 0,
    heard: heardStart(p.heard).heard,
    shuffle: own.shuffle === true,
    repeat: own.repeat === 'all' || own.repeat === 'one' ? own.repeat : 'off',
  };
}
const prefs = readPrefs();
let heard: HeardVolume = heardStart(prefs.heard);
function keepPrefs() {
  const { queue, volume, muted } = get();
  const p: Prefs = {
    volume,
    muted,
    heard: heard.heard,
    shuffle: queue.shuffle,
    repeat: queue.repeat,
  };
  LS.set(PREFS, JSON.stringify(p));
}

export const useMusicPlayer = create<MusicPlayer>(() => ({
  queue: emptyQueue(prefs),
  on: false,
  getting: false,
  percent: null,
  problem: null,
  gaveWay: false,
  volume: prefs.volume,
  muted: prefs.muted,
  open: false,
}));
const { getState: get, setState: set } = useMusicPlayer;

/** Where the song is. On its own: it changes four times a second, the rest hardly. */
export const useMusicTime = create<{ time: number; duration: number }>(() => ({
  time: 0,
  duration: 0,
}));

/** The song in the player, playing or paused. */
export const useSongNow = (): Song | null =>
  useMusicPlayer((s) => songNow(s.queue));
export type SongState = 'playing' | 'getting' | 'paused' | null;
/** What the player does with this song, for its row in a list; null when it is not the one in the player. */
export const useSongState = (key: string): SongState =>
  useMusicPlayer((s) =>
    songNow(s.queue)?.key !== key
      ? null
      : !s.on
        ? 'paused'
        : s.getting
          ? 'getting'
          : 'playing'
  );

// ---------------------------------------------------------------- the element
let el: HTMLAudioElement | null = null;
/** The next song's element, and the song in it. The two change places when its turn comes. */
let spare: HTMLAudioElement | null = null;
let spareKey: string | null = null;
let spareAt = 0;
/** The browser lets only the element play that a press started. */
let onlyOne = false;
/** The number of the queue's item that is in the element; null with none. */
let loaded: number | null = null;
/** Goes up with every song put in the element: what was asked about the one before is dropped. */
let turn = 0;
/** Where the song is to start, until it is there. */
let startAt = 0;
/** The element gave an error: the song has to be asked for again. */
let broken = false;
/** Times the song was asked for again although the node has it. */
let again = 0;
let askedAt = 0;
let statusAt = 0;
let asking = false;
/** What the node said last of the song, and how often it was asked. */
let said: ResourceStatus | null = null;
let answers = 0;
/** It was heard since it was put in. */
let sounded = false;
/** Songs in a row that could not be played. */
let failures = 0;
const FAILURES_MAX = 4;

/** How long a song may give nothing at all before it is skipped. */
const NOTHING_MS = 60_000;
/** And how long it may take to start, however slowly it comes in. */
const START_MS = 5 * 60_000;
/** Silence is explained once it lasts this long. */
const QUIET_MS = 600;
/** At the end of a song without word that it ended. */
const END_MS = 3000;
const END_NEAR = 1.5;
/** So near its end (s) there is no use in asking for the song again: it was heard. */
const OVER = 3;
const TICK_MS = 500;
/** A tick can come late (the app in the background, the device asleep): it counts for this much at most. */
const TICK_MAX = 20_000;
const STATUS_MS = 3000;
/** A node that streams can start the song, and it broke off: it is asked for again this often. */
const RESUME_MS = 3000;
/** The node is still fetching it: the song is asked for again this often. */
const AGAIN_MS = 10_000;
/** The node has it and still nothing comes: once more. */
const STUCK_MS = 15_000;

const seconds = (d: number) => (Number.isFinite(d) && d > 0 ? d : 0);

/** Puts the queue's song in the element, and plays it if the player is on. */
function load(from = 0) {
  const item = itemNow(get().queue);
  if (!el || !item) return;
  turn++;
  loaded = item.id;
  broken = asking = sounded = false;
  again = answers = 0;
  said = null;
  still = waited = muteAt = 0;
  statusAt = 0;
  watched = false;
  sign = '';
  // On from a place in the same song: its length is known from before, and tells how far that is.
  const { duration } = useMusicTime.getState();
  useMusicTime.setState({ time: from, duration: from ? duration : 0 });
  set({ percent: null, problem: null, getting: get().on });
  showCard();
  if (from || !takeSpare(item.song)) ask();
  else if (isGuess(item.song)) void find(item.song, false);
  early();
}
/** The song waits in the other element already: that one plays now. */
function takeSpare(song: Song): boolean {
  if (
    !el ||
    !spare ||
    spareKey !== song.key ||
    spare.error ||
    !isIn(spare, song)
  ) {
    dropSpare();
    return false;
  }
  [el, spare] = [spare, el];
  dropSpare();
  const { volume, muted, on } = get();
  el.volume = volume;
  el.muted = muted;
  askedAt = Date.now();
  startAt = 0;
  moved();
  if (on) play();
  return true;
}
/** Loads the next song into the other element. */
function fillSpare(song: Song) {
  if (!spare || onlyOne) return;
  // It broke off (the node started anew): once more, after a while.
  const again = spare.error !== null && Date.now() - spareAt >= AGAIN_MS;
  const file = songFile(song);
  if (!file || (spareKey === song.key && !again && isIn(spare, song))) return;
  spareKey = song.key;
  spareAt = Date.now();
  spare.src = songSrc(file);
}
function dropSpare() {
  spareKey = null;
  if (!spare?.hasAttribute('src')) return;
  spare.removeAttribute('src');
  spare.load();
}
/** Asks the node for the song, from the place it is at. */
function ask() {
  const item = itemNow(get().queue);
  if (!el || !item) return;
  broken = false;
  askedAt = Date.now();
  startAt = useMusicTime.getState().time;
  const file = songFile(item.song);
  if (file) el.src = songSrc(file);
  if (!file || isToFind(item.song)) void find(item.song, !file);
  if (get().on) play();
}
/** Reads which file the video in the player is. `waits`: nothing plays before that is known. */
async function find(song: Song, waits: boolean) {
  const mine = turn;
  if (waits) empty();
  const file = await findFile(song);
  if (!waits || mine !== turn) return;
  if (file) ask();
  else if (get().on) skip(msg('It is no longer on QDN.'));
  else broken = true;
}
/** The element has the song's file. Of a video whose listing came late it may be another one. */
function isIn(audio: HTMLAudioElement, song: Song): boolean {
  const file = songFile(song);
  return file !== null && audio.getAttribute('src') === songSrc(file);
}
function play() {
  const mine = el;
  mine?.play().catch((e: unknown) => {
    // Sound not allowed without a press; the rest comes as an error of the element.
    if ((e as Error)?.name !== 'NotAllowedError' || mine !== el || !el.paused)
      return;
    if (el === first || !first) return setOn(false);
    // Not in the second element: the first one may play.
    onlyOne = true;
    [el, spare] = [first, el];
    dropSpare();
    ask();
  });
}
/** Takes the song out: the node is asked for no more of it. */
function unload() {
  turn++;
  loaded = null;
  broken = false;
  dropSpare();
  empty();
}
function empty() {
  if (!el?.hasAttribute('src')) return;
  el.removeAttribute('src');
  el.load();
}

function setOn(on: boolean) {
  const s = get();
  if (s.on !== on)
    set({
      on,
      getting: on && !sounding(),
      ...(on ? { problem: null, gaveWay: false } : {}),
    });
  if (on && !timer) {
    lastTick = Date.now();
    timer = window.setInterval(tick, TICK_MS);
  } else if (!on) {
    clearInterval(timer);
    timer = 0;
    keepPlace();
  }
  showPlace();
}
const sounding = () =>
  Boolean(el && !el.paused && sounded && el.readyState > 2);

/** The component's <audio>. */
let first: HTMLAudioElement | null = null;
/** The component's <audio>, for as long as the app is open. */
export function attachMusic(audio: HTMLAudioElement): () => void {
  el = first = audio;
  el.volume = prefs.volume;
  el.muted = prefs.muted;
  // In the page as well: others look there for what plays.
  const second = document.createElement('audio');
  second.className = audio.className;
  second.preload = 'auto';
  audio.after(second);
  spare = second;
  const off = [listen(audio), listen(second)];
  document.addEventListener('play', onOther, true);
  document.addEventListener('volumechange', onOther, true);
  const offVideo = usePlayerHost.subscribe((s, was) => {
    if (s.place === 'mini' && was.place !== 'mini') queueMicrotask(meetBar);
  });
  document.addEventListener('timeupdate', followVideo, true);
  const offHidden = useSettings.subscribe((s, was) => {
    if (s.hidden !== was.hidden) dropHiddenSongs();
  });
  window.addEventListener('pagehide', keepPlace);
  void restore();
  return () => {
    off.forEach((f) => f());
    document.removeEventListener('play', onOther, true);
    document.removeEventListener('volumechange', onOther, true);
    document.removeEventListener('timeupdate', followVideo, true);
    offVideo();
    offHidden();
    window.removeEventListener('pagehide', keepPlace);
    setOn(false);
    unload();
    letKeysGo();
    second.remove();
    el = first = spare = null;
  };
}
/** What happens in one of the two elements, while it is the one that plays. */
function listen(audio: HTMLAudioElement): () => void {
  const on: Partial<Record<keyof HTMLMediaElementEventMap, () => void>> = {
    // Also when something else starts it: the song of the queue may have changed since it paused.
    play: () => {
      if (audio.paused) return;
      const item = itemNow(get().queue);
      if (!item) return audio.pause();
      if (!get().on) begin();
      if (loaded !== item.id) load(useMusicTime.getState().time);
      else if (audio.error) ask();
    },
    // Not by its own end, nor by the next song: paused by a button, or by the Revs.
    pause: () => {
      if (audio.paused && !audio.ended && !audio.error && get().on)
        setOn(false);
    },
    loadedmetadata: () => {
      audio.playbackRate = 1;
      const d = seconds(audio.duration);
      if (startAt > 0 && (!d || startAt < d - OVER))
        audio.currentTime = startAt;
      startAt = 0;
      moved();
    },
    durationchange: moved,
    seeked: moved,
    timeupdate: () => {
      if (loaded === null || broken) return;
      useMusicTime.setState({ time: startAt || audio.currentTime });
      if (get().getting) tick();
    },
    ended: () => {
      // The end of a file that is not all here is no end.
      if (loaded !== null && !broken) ended();
    },
    error: () => {
      if (loaded === null || !audio.getAttribute('src')) return;
      broken = true;
      statusAt = 0;
      if (get().on) tick();
    },
  };
  const all = Object.entries(on).map(
    ([type, f]) => [type, () => audio === el && f()] as const
  );
  all.forEach(([type, f]) => audio.addEventListener(type, f));
  return () => all.forEach(([type, f]) => audio.removeEventListener(type, f));
}
function moved() {
  if (!el) return;
  useMusicTime.setState({
    time: startAt || el.currentTime,
    duration: seconds(el.duration),
  });
  showPlace();
}

// ---------------------------------------------------------------- waiting for a song
let timer = 0;
let lastTick = 0;
/** What there was of the song at the last look. */
let sign = '';
let lastTime = 0;
/** For how long (ms) nothing came of it, nothing was heard of it, and how long it has taken to start. */
let still = 0;
let quiet = 0;
let waited = 0;

function tick() {
  const now = Date.now();
  const gap = Math.min(TICK_MAX, now - lastTick);
  lastTick = now;
  const item = itemNow(get().queue);
  if (!el || !item || loaded !== item.id || !get().on) return;
  if (!sounded && el.hasAttribute('src') && !isIn(el, item.song)) return ask();
  const at = el.currentTime;
  const heardNow =
    !broken && !el.paused && at !== lastTime && el.readyState > 1;
  lastTime = at;
  quiet = heardNow ? 0 : quiet + gap;
  if (heardNow) {
    if (!sounded && isMute(item.song)) {
      muteAt ||= now;
      if (now - muteAt > MUTE_MS) return skip(msg('It could not be played.'));
    } else if (!sounded && at > 0.2) {
      sounded = true;
      failures = 0;
      notePlayed(item.song);
    }
    if (sounded && get().getting) {
      set({ getting: false, percent: null });
      showPlace();
    }
    if (now - keptAt > 5000) keepPlace();
  } else if (quiet >= QUIET_MS && !get().getting && !el.ended)
    set({ getting: true });

  const left = seconds(el.duration) - at;
  if (
    sounded &&
    seconds(el.duration) &&
    left < OVER &&
    (broken || quiet >= (left < END_NEAR ? END_MS : STUCK_MS))
  )
    return ended();

  const got = el.buffered.length ? el.buffered.end(el.buffered.length - 1) : 0;
  const was = sign;
  sign = [
    turn,
    at.toFixed(1),
    el.readyState,
    got.toFixed(1),
    get().percent,
    said?.localChunkCount,
  ].join();
  still = sign === was ? still + gap : 0;
  if (!sounded) waited += gap;
  if (still >= NOTHING_MS || waited >= START_MS)
    return skip(msg('It did not arrive from your node in time.'));
  early();
  const wait = askIn();
  if (wait !== null && !asking && now - statusAt >= wait)
    void lookUp(item.song);
}
/** So long a video may run without any sound: it has none, or none this browser can decode. */
const MUTE_MS = 1500;
let muteAt = 0;
const isMute = (song: Song): boolean =>
  isVideoSong(song) &&
  (el as { webkitAudioDecodedByteCount?: number } | null)
    ?.webkitAudioDecodedByteCount === 0;
/** How long after its last answer the node is asked about the song again; null: not at all. */
function askIn(): number | null {
  const isWaiting = quiet >= 1500 || broken;
  // One that streams says when the song starts, and which parts of it are here, up to its end.
  if (nodeStreams() && said?.status !== 'READY')
    return sounded && !isWaiting
      ? STATUS_MS
      : askAgainIn(said, answers) || STATUS_MS;
  return isWaiting ? STATUS_MS : null;
}

/** Statuses of a song that no waiting brings, and what the player says then (tr). */
const NEVER: Record<string, string> = {
  NOT_PUBLISHED: msg('It is no longer on QDN.'),
  BLOCKED: msg('It is blocked on your node.'),
  UNSUPPORTED: msg('Your node cannot open it.'),
  BUILD_FAILED: msg('Your node cannot open it.'),
};
/** So long a video that is not where nearly all are waits for its listing: that may name another place. */
const GUESS_MS = 20_000;
/** Asks the node how far it is with the song, and for the song again when that helps. */
async function lookUp(song: Song) {
  const file = songFile(song);
  if (!file) return;
  const mine = turn;
  asking = true;
  const s = await status(file.service, file.name, file.identifier, false).catch(
    () => null
  );
  if (mine !== turn) return;
  asking = false;
  statusAt = Date.now();
  // The node does not answer: the time runs on.
  if (!s) return;
  said = s;
  answers++;
  noteStatus(songSrc(file), s);
  if (!get().on) return;
  // (Not while it plays: what it has goes on, and the node may be wrong for a moment.)
  if (NEVER[s.status] && (!sounded || broken)) {
    // (One that was heard is where it was looked for.)
    const waits = !sounded && isGuess(song) && waited < GUESS_MS;
    if (waits && s.status === 'NOT_PUBLISHED') return void find(song, false);
    return skip(NEVER[s.status]);
  }
  const here = s.status === 'READY';
  const percent = here
    ? null
    : Math.round(Math.min(100, Math.max(0, Number(s.percentLoaded) || 0)));
  if (get().percent !== percent) set({ percent });
  if (here) {
    if (!broken && still < STUCK_MS) return;
    if (again++ >= 2) return skip(msg('It could not be played.'));
    ask();
  } else if (
    broken &&
    Date.now() - askedAt >= (canStart(s) ? RESUME_MS : AGAIN_MS)
  )
    ask();
}

/** The song cannot be played: says so (`why`: in English), and goes on to the next one, unless it is no use. */
function skip(why: string) {
  const song = songNow(get().queue);
  if (!song) return;
  failures++;
  const next = stepOn(get().queue, false);
  if (failures >= FAILURES_MAX || !next || songNow(next) === song) {
    unload();
    setOn(false);
    const problem =
      failures >= FAILURES_MAX
        ? msg('The last songs did not play. Your node may be busy or offline.')
        : why;
    set({ problem, percent: null });
    if (!get().open)
      toast.info(
        failures >= FAILURES_MAX
          ? t('The music stopped')
          : t('“{title}” did not play', { title: song.title }),
        tr(problem)
      );
    failures = 0;
    return;
  }
  toast.info(t('Skipped “{title}”', { title: song.title }), tr(why));
  setQueue(next);
  load();
}

function ended() {
  const over = songNow(get().queue);
  const { duration } = useMusicTime.getState();
  if (over) noteSongPlace(over.key, duration, duration);
  const next = stepOn(get().queue, true);
  if (!next) {
    // The end of the queue: the last song stays, at its start.
    loaded = null;
    setOn(false);
    unload();
    useMusicTime.setState({ time: 0 });
    keepPlace();
    return showPlace();
  }
  setQueue(next);
  load();
}

// ---------------------------------------------------------------- the next songs, fetched ahead
const EARLY = 2;
/** The one after the next, when it is bigger, is not asked for yet: it takes room on the node. */
const EARLY_MAX = 40_000_000;
/** After so long with the same songs to come (a quick look through the queue asks for none). */
const EARLY_MS = 4000;
/** The song that plays is still being fetched: the next one waits until this near its end (s). */
const EARLY_LEFT = 40;
let earlyFor = '';
let earlyAt = 0;
/** Has the node fetch the next songs once this one plays, and loads the first of them. */
function early() {
  const queue = withRound(get().queue);
  if (queue !== get().queue) set({ queue });
  const songs = comingUp(queue, EARLY);
  const key = songs.map((s) => s.key).join();
  if (key !== earlyFor) {
    earlyFor = key;
    earlyAt = Date.now();
    if (songs[0]?.key !== spareKey) dropSpare();
    return;
  }
  if (Date.now() - earlyAt < EARLY_MS || !sounded || get().getting) return;
  // Small, and nothing can be fetched before it is known.
  for (const s of songs) if (isToFind(s)) void findFile(s);
  const { time, duration } = useMusicTime.getState();
  if (
    nodeStreams() &&
    said?.status !== 'READY' &&
    !(duration && duration - time < EARLY_LEFT)
  )
    return;
  const [next, later] = songs;
  const file = next && songFile(next);
  if (!file) return;
  const s = getAhead(file);
  if (canStart(s)) fillSpare(next);
  // One at a time: they would share the line.
  const after = s?.status === 'READY' && later && songFile(later);
  const size = after ? songSize(later) : 0;
  if (after && size > 0 && size <= EARLY_MAX) getAhead(after);
}

// ---------------------------------------------------------------- one sound at a time
/** The music starts (it was off): a video that plays pauses, and the bar is the music's. */
function begin() {
  setOn(true);
  takeKeys();
  // A trailer, a preview with its sound on.
  document.querySelectorAll<HTMLMediaElement>('video, audio').forEach((m) => {
    if (m !== el && !m.paused && audible(m)) m.pause();
  });
  const { session, place } = usePlayerHost.getState();
  if (!session) return;
  if (place === 'mini') return closeVideo();
  const v = livePlayer.current?.video;
  if (v) v.pause();
  else if (session.player.autoPlay) holdBack(true);
}
const audible = (m: HTMLMediaElement) => !m.muted && m.volume > 0;
/** Something else plays: a video, a Rev, a preview with its sound turned on. */
function onOther(e: Event) {
  const m = e.target;
  if (!(m instanceof HTMLMediaElement) || m === el || m.paused) return;
  if (audible(m) || (e.type === 'play' && m.closest('.qplayer'))) giveWay();
}
function giveWay() {
  if (itemNow(get().queue)) set({ gaveWay: true });
  if (get().on) {
    setOn(false);
    el?.pause();
  }
  letKeysGo();
}
/** A video went into the mini player: there is one bar. */
function meetBar() {
  const { session, place } = usePlayerHost.getState();
  if (!session || place !== 'mini' || !get().on) return;
  // It plays once it is here. One that is paused gives the bar to the music (its place is saved).
  if (videoComes()) giveWay();
  else closeVideo();
}
/** A video is being fetched, and plays once it is here. */
function videoComes(): boolean {
  const { session, broken: bad } = usePlayerHost.getState();
  if (!session || livePlayer.current?.video) return false;
  const { player, hold } = session;
  return Boolean(player.autoPlay && !hold && !player.failed && !bad);
}
function videoPlays(): boolean {
  const v = livePlayer.current?.video;
  return v ? !v.paused && !v.ended : videoComes();
}

const isShown = (song: Song): boolean => {
  const { name, metadataId } = videoOfSong(song);
  const v = usePlayerHost.getState().session?.item;
  return (
    v?.metadataId === metadataId && v.name.toLowerCase() === name.toLowerCase()
  );
};
/** Its video was watched since the sound stopped: the sound goes on from where that is now. */
let watched = false;
function followVideo(e: Event) {
  const video = livePlayer.current?.video;
  const song = songNow(get().queue);
  if (get().on || !video || e.target !== video || !song) return;
  if (!isVideoSong(song) || !isShown(song)) return;
  watched = true;
  // (After its end from its start, as a song.)
  useMusicTime.setState({ time: video.ended ? 0 : video.currentTime });
}
/** The page of a music video, or its place in a playlist (`page`); when its sound plays, from where that is. */
export function watchVideo(song: Song, page?: string): void {
  const { name, metadataId } = videoOfSong(song);
  const path = page ?? musicVideoPath(name, metadataId);
  closeNowPlaying();
  if (songNow(get().queue)?.key !== song.key) return navigate(path);
  // The video itself plays, in the small player: it goes on.
  if (isShown(song) && videoPlays()) return navigate(path);
  const { time } = useMusicTime.getState();
  // The page takes a moment to start: the sound does not run ahead of it.
  pauseMusic();
  navigate(`${path}${page ? '&' : '?'}t=${startParam(time)}`);
  // It is open already, paused by the music.
  if (isShown(song)) livePlayer.current?.seek(time);
}

let keys: MediaClaim | null = null;
function takeKeys() {
  if (!keys) {
    keys = claimMediaKeys(0);
    keys.handle({
      play: playMusic,
      pause: pauseMusic,
      stop: pauseMusic,
      nexttrack: nextSong,
      previoustrack: previousSong,
      seekto: (d) => {
        if (d.seekTime != null) seekMusic(d.seekTime);
      },
      seekbackward: (d) =>
        skipMusic(-(d.seekOffset || useSettings.getState().seekStep)),
      seekforward: (d) =>
        skipMusic(d.seekOffset || useSettings.getState().seekStep),
    });
  }
  showCard();
  showPlace();
}
function letKeysGo() {
  keys?.release();
  keys = null;
}
/** The picture of the video in the player, once it was read. */
let picture: { of: string; src: string | null } | null = null;
function showCard() {
  const s = songNow(get().queue);
  const video = s && isVideoSong(s) ? s : null;
  keys?.card(
    s && {
      title: s.title,
      artist: artistLabel(s),
      album: s.album ?? 'Q-Tube',
      artwork: video
        ? picture?.of === s.key
          ? picture.src
          : null
        : s.cover && coverSrc(s.cover),
    }
  );
  if (!keys || !video || picture?.of === video.key) return;
  picture = { of: video.key, src: null };
  const { name, metadataId } = videoOfSong(video);
  void poster(name, metadataId).then(
    (src) => {
      if (picture?.of !== video.key) return;
      picture.src = src;
      showCard();
    },
    () => {
      // The node does not have it yet: it is asked again the next time.
      if (picture?.of === video.key) picture = null;
    }
  );
}
function showPlace() {
  const { time, duration } = useMusicTime.getState();
  keys?.place({ playing: get().on, duration, position: time });
}

// ---------------------------------------------------------------- kept on the device
let keepTimer = 0;
let keptAt = 0;
/** Something was put in before what was kept could be read: that one stays. */
let used = false;

function setQueue(queue: Queue) {
  used = true;
  set({ queue });
  clearTimeout(keepTimer);
  keepTimer = window.setTimeout(() => {
    const q = get().queue;
    void (q.items.length ? idb.set(QUEUE, toKeep(q)) : idb.del(QUEUE));
  }, 800);
}
function keepPlace() {
  keptAt = Date.now();
  const song = songNow(get().queue);
  const { time, duration } = useMusicTime.getState();
  if (!song || !used) return;
  LS.set(PLACE, JSON.stringify({ key: song.key, time, duration }));
  noteSongPlace(song.key, time, duration);
}
/** The queue as it was left, paused. Nothing is asked of the node before Play. */
async function restore() {
  const queue = fromKept(await idb.get<unknown>(QUEUE));
  if (!queue || used) return;
  used = true;
  set({ queue });
  try {
    const p = JSON.parse(LS.get(PLACE) || '{}') as {
      key?: unknown;
      time?: unknown;
      duration?: unknown;
    };
    if (p.key === songNow(queue)?.key)
      useMusicTime.setState({
        time: seconds(Number(p.time)),
        duration: seconds(Number(p.duration)),
      });
  } catch {
    /* from its start */
  }
  dropHiddenSongs();
}
/** A publisher was hidden: its songs leave the queue. */
function dropHiddenSongs() {
  const keysOf = hiddenKeys(hiddenNamesNow());
  if (!keysOf.size) return;
  const { queue } = get();
  const next = without(queue, (x) => isHiddenName(keysOf, x.song.name));
  if (next === queue) return;
  if (!next.items.length) return closeMusic();
  const same = itemNow(next)?.id === itemNow(queue)?.id;
  setQueue(next);
  if (same) return;
  if (get().on) load();
  else {
    unload();
    useMusicTime.setState({ time: 0, duration: 0 });
    showCard();
  }
}

// ---------------------------------------------------------------- what the app calls
/**
 * Plays these songs, from the one at `start` (an index) or, shuffled, from any of them when it is
 * left out. `shuffle`: turns it on or off; left out, it stays as it is. `resume`: a long song at
 * `start` goes on where it was left.
 */
export function playSongs(
  songs: readonly Song[],
  opts: { start?: number; shuffle?: boolean; resume?: boolean } = {}
): void {
  if (!songs.length) return;
  const { queue } = get();
  const shuffle = opts.shuffle ?? queue.shuffle;
  failures = 0;
  setQueue(
    queueOf(songs, opts.start ?? null, { shuffle, repeat: queue.repeat })
  );
  keepPrefs();
  const first = opts.resume ? songNow(get().queue) : null;
  const left = first && songPlace(first.key);
  if (left) useMusicTime.setState(left);
  start(left?.time);
}
/** A row's own play button: pauses the song when it is the one that plays, goes on when it is paused, else plays the list from it (`resume` as for playSongs). */
export function playOrPause(
  songs: readonly Song[],
  index: number,
  resume = false
): void {
  if (songs[index] && songNow(get().queue)?.key === songs[index].key)
    toggleMusic();
  else playSongs(songs, { start: index, resume });
}
/** The queue's song from its start, or from a place in it. */
function start(from = 0) {
  if (!get().on) begin();
  load(from);
}
export function playMusic(): void {
  const item = itemNow(get().queue);
  if (!item || get().on) return;
  failures = 0;
  begin();
  const { time } = useMusicTime.getState();
  if (loaded !== item.id) load(time);
  else if (broken) ask();
  else {
    if (watched) seekMusic(time);
    play();
  }
  watched = false;
}
export function pauseMusic(): void {
  if (!get().on) return;
  setOn(false);
  el?.pause();
}
export const toggleMusic = (): void => (get().on ? pauseMusic() : playMusic());

/** Steps follow each other quickly: only the song they end on is asked for. */
const STEP_MS = 350;
let stepAt = 0;
let stepTimer = 0;
function step(next: Queue) {
  setQueue(next);
  failures = 0;
  clearTimeout(stepTimer);
  const quick = Date.now() - stepAt < STEP_MS;
  stepAt = Date.now();
  if (!quick) return start();
  if (!get().on) begin();
  unload();
  useMusicTime.setState({ time: 0, duration: 0 });
  set({ getting: true, percent: null });
  showCard();
  stepTimer = window.setTimeout(() => {
    if (loaded === null && itemNow(get().queue)) load();
  }, STEP_MS);
}
/** The Next button: on to the next song, also with Repeat this song on. */
export function nextSong(): void {
  const next = stepOn(get().queue, false);
  if (next) step(next);
}
/** Back to the start of the song, or in its first seconds to the one before it. */
export function previousSong(): void {
  const { queue } = get();
  const before = useMusicTime.getState().time > 4 ? null : stepBack(queue);
  if (before) step(before);
  else if (queue.items.length) {
    seekMusic(0);
    playMusic();
  }
}
/** Plays this item of the queue. */
export function playItem(id: number): void {
  const { queue } = get();
  if (itemNow(queue)?.id === id) return toggleMusic();
  step(atItem(queue, id));
}
export function seekMusic(to: number): void {
  const { duration } = useMusicTime.getState();
  const at = Math.max(0, duration ? Math.min(to, duration - 0.25) : to);
  if (!itemNow(get().queue)) return;
  clearTimeout(jumpTimer);
  if (el && loaded !== null && el.readyState > 0 && !broken) {
    const hangs = el.seeking;
    el.currentTime = at;
    if (hangs && nodeStreams()) jumpAgain(at);
  } else startAt = at;
  still = quiet = 0;
  useMusicTime.setState({ time: at });
  showPlace();
}

/** Back (less than 0) or forward by so many seconds. */
export const skipMusic = (by: number): void =>
  seekMusic(useMusicTime.getState().time + by);

let jumpTimer = 0;
/** The browser still waits for the place of the jump before, which may be long in coming: the song is opened anew at this one. */
function jumpAgain(to: number) {
  const mine = turn;
  jumpTimer = window.setTimeout(() => {
    if (mine !== turn || !el?.seeking || broken) return;
    useMusicTime.setState({ time: to });
    ask();
  }, 700);
}

const list = (songs: Song | readonly Song[]): readonly Song[] =>
  'key' in songs ? [songs] : songs;
/**
 * Into the queue right after the song that plays. With nothing in the player, it plays, unless a
 * video does: that one goes on, and the queue waits for its Play.
 */
export function playNext(songs: Song | readonly Song[]): void {
  put(list(songs), withNext, ([{ title }, ...more]) =>
    more.length
      ? tn(more.length + 1, '{n} song plays next', '{n} songs play next')
      : t('“{title}” plays next', { title })
  );
}
/** To the end of the queue: it plays last. With nothing in the player, as with playNext. */
export function addToQueue(songs: Song | readonly Song[]): void {
  put(list(songs), withLast, (put) => {
    const { length } = put;
    if (length === 1)
      return t('“{title}” is in the queue', { title: put[0].title });
    return put.some(isVideoSong)
      ? tn(
          length,
          '{n} song or video is in the queue',
          '{n} songs and videos are in the queue'
        )
      : tn(length, '{n} song is in the queue', '{n} songs are in the queue');
  });
}
function put(
  songs: readonly Song[],
  how: typeof withNext,
  says: (songs: readonly Song[]) => string
) {
  if (!songs.length) return;
  if (!itemNow(get().queue) && !videoPlays())
    return playSongs(songs, { start: 0, shuffle: false });
  setQueue(how(get().queue, songs));
  toast.brief(says(songs));
}
export const removeFromQueue = (id: number): void => {
  if (itemNow(get().queue)?.id !== id)
    setQueue(without(get().queue, (x) => x.id === id));
};
/** Moves an item to the place `to` in the queue (an index of `queue.items`). */
export const moveInQueue = (id: number, to: number): void =>
  setQueue(withMoved(get().queue, id, to));
/** Takes away all that comes after the song that plays. */
export const clearNext = (): void => setQueue(withoutNext(get().queue));

export function setShuffle(on: boolean): void {
  setQueue(withShuffle(get().queue, on));
  keepPrefs();
}
export function setRepeat(repeat: Repeat): void {
  setQueue({ ...get().queue, repeat });
  keepPrefs();
}

export function setMusicVolume(x: number): void {
  heard = heardNext(heard, get().volume, performance.now());
  const volume = Math.min(1, Math.max(0, Math.round(x * 100) / 100));
  set({ volume, muted: volume === 0 });
  if (el) {
    el.volume = volume;
    el.muted = volume === 0;
  }
  keepPrefs();
}
export function toggleMusicMute(): void {
  // Turned down to nothing: the last volume there was to hear comes back.
  if (get().volume === 0) return setMusicVolume(heard.heard);
  const muted = !get().muted;
  set({ muted });
  if (el) el.muted = muted;
  keepPrefs();
}

export const openNowPlaying = (): void =>
  set({ open: songNow(get().queue) !== null });
export const closeNowPlaying = (): void => set({ open: false });
/** Stops the music and puts the player away, with its queue. */
export function closeMusic(): void {
  setOn(false);
  unload();
  clearTimeout(stepTimer);
  letKeysGo();
  set({ problem: null, percent: null, gaveWay: false, open: false });
  setQueue(emptyQueue(get().queue));
  useMusicTime.setState({ time: 0, duration: 0 });
}
