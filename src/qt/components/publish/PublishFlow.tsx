// The publish window: pick or drop video files, check the details (the title comes from the
// file name and the thumbnail from a frame), publish, and watch the result. A full-screen sheet
// on phones, a centred dialog on larger screens. A song goes the same way: its title and cover come
// from its tags, and it becomes a video when Publish is pressed (songMaker.ts).
//
// Publishing is one request, confirmed once in Qortal Hub: each video file right before its
// listing, then its subtitles, then the playlist (more requests past 20 resources; an existing
// playlist goes in one of its own, read again after the files are up). On a public
// node with a file it may refuse, it is two: the video files, then the listings of those that
// went through. A video keeps its identifiers for as long as the window is open, so trying again
// updates the same video instead of publishing a second copy.
import clsx from 'clsx';
import {
  AlertTriangle,
  ChevronDown,
  CloudUpload,
  FolderOpen,
  Info,
  Plus,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { MentionBox } from '../MentionBox';
import { useKeepFocus } from './title/useKeepFocus';
import {
  chosenGenres,
  filedWith,
  GENRE_WORDS,
  oldChoice,
  talkOf,
  type Filed,
  type FiledKind,
  type VideoKind,
} from '../../lib/genres';
import { GenreField } from '../GenreField';
import { T } from '../T';
import { TalkChoice } from '../TalkChoice';
import { HOST, isGo } from '../../lib/core';
import { qort } from '../../lib/format';
import { markGone } from '../../lib/gone';
import { msg, t, tc, tn, tr } from '../../lib/i18n.ts';
import type { WatchNextRef } from '../../lib/metaDoc';
import {
  alreadyOnQdn,
  buildPlan,
  listedVersion,
  newPlaylistKeys,
  playlistBody,
  playlistKey,
  playlistResource,
  PUBLIC_NODE_FILE_LIMIT,
  publishResources,
  refreshPlaylist,
  resourceKey,
  slugOf,
  titleFromFileName,
  unitFee,
  usesPublicNode,
  VIDEO_BASE,
  type PlannedVideo,
  type PlaylistChoice,
  type PlaylistKeys,
  type PublishPlan,
  type PublishResource,
  type VideoInput,
  type VideoKeys,
} from '../../lib/publishVideo';
import {
  playlistChanged,
  queryClient,
  useActiveName,
  useBalance,
  useBalanceWatch,
  useRecentNames,
  useSession,
  useSetActiveName,
  videosChanged,
} from '../../lib/queries';
import { openQuickRev } from '../../lib/rev';
import { revVideoProblem } from '../../lib/revLimits.ts';
import { navigate, playlistPath, watchPath } from '../../lib/router';
import * as svc from '../../lib/service';
import { NAMES_UNREAD, noNameText, signIn } from '../../lib/service';
import { errorText, toast } from '../../lib/store';
import type { PlaylistCard } from '../../lib/types';
import { NameSwitch } from '../NameSwitch';
import { collectionNow, rememberCollection } from '../../lib/qshareCollections';
import { clearDrafts, draftsFor, draftsNeed, isSubtitleFile, SUBTITLE_ACCEPT, subDrafts, useMatchedDrafts } from '../../lib/subtitles/drafts';
import { inSendOrder, subtitleResource, tooLargeForPublicNode } from '../../lib/subtitles/publish';
import { SubsTray, takeSubtitleFiles } from '../subtitles/SubsEdit';
import type { WatchNextLocal } from '../WatchNextPicker';
import {
  confirmOpen,
  dialogKeyDown,
  useCloseGuard,
  useDialogFocus,
} from './dialog';
import { fitPlan } from './fitPlan';
import { droppedFolders, inOrder } from './folders';
import { clipsToPublish, useHoverClips } from './hoverClipMaker';
import { ItemCard, type ItemPicks } from './ItemCard';
import {
  changeFilings,
  openFilings,
  isVideoKind,
  type Filings,
  type LeftForm,
  type PublishForms,
} from './kindChange';
import { linkOf, normalizeLink } from '../../lib/videoLinks';
import {
  carriedVideos,
  isReadSong,
  isSong,
  itemListingKey,
  itemsOf,
  itemsReducer,
  loadPrefs,
  localItemOf,
  needsPicture,
  newItem,
  savePrefs,
  videoFiles,
  type Item,
  type ItemAction,
  type SongItem,
} from './items';
import {
  bestFrame,
  checkVideo,
  coverToExtracts,
  imageToCover,
  readVideo,
} from './media';
import { DoneView, ProgressView } from './ProgressStep';
import {
  afterRemoval,
  afterRequest,
  asSent,
  fileRequests,
  filesUp,
  isUp,
  leavesUnfinished,
  listingRequests,
  needsTwoSteps,
  newSendState,
  omit,
  playlistCurrent,
  playlistDue,
  processed,
  requestsAtOnce,
  staleAfterReading,
  summaryOf,
  type SendState,
} from './sendState';
import { ShareFields } from './ShareFields';
import { ShareDone, ShareProgressView } from './ShareProgress';
import {
  loadShareForm,
  planShares,
  saveShareForm,
  shareCount,
  shareLacks,
} from './sharePlan';
import {
  isShareDone,
  newShareState,
  sendShares,
  type ShareState,
} from './shareSend';
import { songVideo, type SongVideo } from './songMaker';
import { canMakeSongVideo, isSongFile, readSong, SONG_ACCEPT } from './songVideo';
import { TypeSwitch, type SwitchType } from './TypeSwitch';

/** Your playlists for "Add to a playlist": pages of 100 (five at most), newest first. */
async function ownPlaylists(name: string): Promise<PlaylistCard[]> {
  const out: PlaylistCard[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 5; page++) {
    const rows = await svc.playlists({ names: [name], limit: 100, offset: page * 100 });
    for (const r of rows)
      if (!seen.has(r.identifier)) {
        seen.add(r.identifier);
        out.push(r);
      }
    // Removed playlists are left out of a page: a short one is not the last one.
    if (!rows.length) break;
  }
  return out;
}

type View = 'pick' | 'details' | 'publishing' | 'done';

/** A folder can have a whole music collection in it: so many files are read from one at once. */
const FOLDER_MAX = 200;

type Notice = {
  tone: 'danger' | 'info' | 'warning';
  text: string;
  /** About the subtitle files: gone once they are complete. */
  subtitles?: boolean;
  /** About songs that no video could be made of: gone with them. */
  songs?: boolean;
} | null;

/** What the area for the files says. Songs are taken in all three; Video speaks only of videos. */
const PICK_TEXT: Record<VideoKind, { title: string; files: string; about?: string }> = {
  video: {
    title: msg('Drag and drop video files here'),
    files: msg('MP4 or WebM, up to 2 GB each. You can pick several at once, and their subtitle files (SRT, VTT, ASS) with them.'),
  },
  music: {
    title: msg('Drag and drop songs or music videos here'),
    files: msg('MP3, M4A, FLAC, WAV and more, or MP4 and WebM videos, up to 2 GB each. You can pick several at once, a whole album too, and their subtitle files (SRT, VTT, ASS) with them.'),
    about: msg('Songs, music videos, concerts, live sets and mixes. A song becomes a video with its cover as the picture. You pick what kind of music it is.'),
  },
  podcast: {
    title: msg('Drag and drop video or audio files here'),
    files: msg('MP4 and WebM videos, or MP3, M4A, FLAC, WAV and more, up to 2 GB each. You can pick several at once, and their subtitle files (SRT, VTT, ASS) with them.'),
    about: msg('Podcasts and interviews. An audio file becomes a video with its cover as the picture. You pick what they are about.'),
  },
};

export function PublishFlow({
  kind = 'video',
  onClose,
  onClassic,
  onNamePicked,
  presetName,
  forms,
  onSwitchType,
}: {
  /** What the videos are published as: Music and podcasts have categories of their own. */
  kind?: VideoKind;
  onClose: () => void;
  onClassic?: () => void;
  /** Another name was picked: the one it was opened for no longer counts. */
  onNamePicked?: () => void;
  /** The name to publish as (else the app's active name). */
  presetName?: string;
  /** It was a movie or a series before: what was picked and typed there. */
  forms?: PublishForms | null;
  /**
   * Another kind chosen. A movie or a series has a window of its own, that opens with what is here
   * (`left`). Without it this one goes on as that kind.
   */
  onSwitchType?: (type: FiledKind, left?: LeftForm) => void;
}) {
  const session = useSession();
  const names = session?.names ?? [];
  const activeName = useActiveName();
  const setActiveName = useSetActiveName();
  const recentNames = useRecentNames();
  const [items, dispatchItems] = useReducer(itemsReducer, forms, itemsOf);
  const [phase, setPhase] = useState<'edit' | 'publishing' | 'done'>('edit');
  // The list of categories goes on after a change of kind, not again after a declined publish.
  const [openGenres, setOpenGenres] = useState(Boolean(forms?.openGenres));
  if (openGenres && phase !== 'edit') setOpenGenres(false);
  const [filings, setFilings] = useState<Filings>(() => openFilings(forms, kind, loadPrefs(kind)));
  const filed = filings[kind] ?? {};
  const setFiled = (next: Filed) => setFilings((f) => ({ ...f, [kind]: next }));
  const { category } = filed;
  const [chosenName, setChosenName] = useState<string | null>(
    presetName ?? null
  );
  const name =
    chosenName && names.includes(chosenName) ? chosenName : activeName;
  const [more, setMore] = useState(false);
  const [playlistSel, setPlaylistSel] = useState(forms?.video?.playlist ?? 'none');
  const [plTitle, setPlTitle] = useState(forms?.video?.plTitle ?? '');
  const [plDesc, setPlDesc] = useState(forms?.video?.plDesc ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [preparing, setPreparing] = useState(false);
  // The song whose video is made now, how much of it is done and how much of all of them (0 to 1).
  const [making, setMaking] = useState<{ key: string; done: number; all: number } | null>(null);
  const [send, setSend] = useState<SendState | null>(null);
  // What is shared on Q-Share too, after the videos; `sharing`: that is what is being sent.
  const [shareForm, setShareForm] = useState(() => loadShareForm(kind, name));
  const [share, setShare] = useState<ShareState | null>(null);
  const [sharing, setSharing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [publicNode, setPublicNode] = useState<boolean | null>(null);
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [fee, setFee] = useState(0.01);
  const [dragging, setDragging] = useState(false);
  const [announce, setAnnounce] = useState('');
  // Listing keys fixed by the first publish (the slug no longer follows the title then).
  const [fixedKeys, setFixedKeys] = useState<Record<string, VideoKeys>>({});

  const ids = useId();
  const titleId = `${ids}-title`;
  const moreId = `${ids}-more`;
  const dialog = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useKeepFocus(body);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const chooseBtn = useRef<HTMLButtonElement>(null);
  const guard = useCloseGuard(dialog);
  const alive = guard.alive;
  const queue = useRef<{ key: string; file: File }[]>([]);
  const current = useRef<{ key: string; ctrl: AbortController } | null>(null);
  const running = useRef(false);
  const songWork = useRef<AbortController | null>(null);
  // The publish as it goes, read between its awaits (the state above is for drawing it).
  const sendRef = useRef<SendState | null>(null);
  const shareRef = useRef<ShareState | null>(null);
  // The playlist's turn is held (svc.inPlaylistOrder): its other changes wait for this publish.
  const holdsPlaylist = useRef(false);
  // Identifiers drawn for each picked video and for a new playlist, kept while the window is open.
  const videoKeys = useRef(new Map<string, VideoKeys>());
  const playlistKeys = useRef<PlaylistKeys | null>(null);
  // Counts changes to the picked videos, so a publish can tell they changed while it prepared.
  const edits = useRef(0);

  const balance = useBalance(Boolean(session));
  const playlists = useQuery({
    queryKey: ['playlists', 'own', name],
    queryFn: () => ownPlaylists(name!),
    enabled: more && Boolean(name),
    staleTime: 2 * 60_000,
  });

  const view: View =
    phase === 'edit' ? (items.length ? 'details' : 'pick') : phase;
  const ready = items.filter((i) => i.phase === 'ready');
  const processing = items.some(
    (i) => i.phase !== 'ready' && i.phase !== 'failed'
  );
  // Made while the details are filled in, once no file is being read any more.
  // (The picture of a song's video never moves.)
  const filmed = ready.filter((i) => !i.song).map((i) => i.file);
  useHoverClips(
    filmed,
    phase === 'edit' && !processing && !preparing
  );
  const prepPct = items.length
    ? Math.floor(
        (100 *
          items.reduce(
            (n, i) =>
              n +
              (i.phase === 'ready' || i.phase === 'failed' ? 1 : i.progress),
            0
          )) /
          items.length
      )
    : 0;
  // The picked videos that subtitle files can belong to, and the files picked for them.
  const subVideos = useMemo(
    () =>
      items
        .filter((i) => i.phase !== 'failed')
        .map((i) => ({ target: i.file, name: i.file.name, title: i.title.trim() || i.file.name })),
    [items]
  );
  const allSubs = useMatchedDrafts(subVideos);
  const subFiles = allSubs.filter((d) => !d.target || subVideos.some((v) => v.target === d.target));
  const publishable = items.filter((i) => i.phase !== 'failed');
  const resourceCount =
    subFiles.length +
    publishable.length * 2 +
    (playlistSel !== 'none' ? 1 : 0) +
    shareCount(kind, publishable, shareForm);
  const feeTotal = resourceCount * fee;
  const lowBalance =
    typeof balance.data === 'number' &&
    resourceCount > 0 &&
    balance.data < feeTotal;
  useBalanceWatch(lowBalance);
  // One from before that is two categories now is no choice yet. Music and podcasts need none.
  const allSongs = kind === 'music' && items.length > 0 && items.every(isSong);
  const noCategory = category == null || Boolean(oldChoice(filed));
  const categoryError = showErrors && noCategory ? t('Choose a category.') : null;
  const playlistError =
    showErrors && playlistSel === 'new' && !plTitle.trim()
      ? t('Name the new playlist.')
      : null;
  // Only when Hub says it publishes through a public node: those refuse large request bodies.
  const tooBigForPublicNode =
    publicNode === true
      ? items.filter(
          (i) => i.phase !== 'failed' && i.file.size > PUBLIC_NODE_FILE_LIMIT
        ).length
      : 0;

  // ---------------------------------------------------------------- dialog behaviour

  useDialogFocus(dialog, chooseBtn);
  useEffect(
    () => () => {
      current.current?.ctrl.abort();
      songWork.current?.abort();
    },
    []
  );

  // A new step: screen readers hear its heading.
  useEffect(() => {
    if (view !== 'pick') heading.current?.focus({ preventScroll: true });
    else if (
      document.activeElement === document.body ||
      dialog.current?.contains(document.activeElement)
    )
      chooseBtn.current?.focus();
  }, [view]);

  useEffect(() => {
    let on = true;
    void unitFee().then((f) => on && setFee(f));
    void usesPublicNode().then((v) => on && setPublicNode(v));
    return () => {
      on = false;
    };
  }, []);

  /**
   * Video files sent (or maybe sent) whose listings only this window can still publish, or what
   * else only it can still complete (see leavesUnfinished).
   */
  const leavesUnlisted = () => {
    const s = sendRef.current;
    return s != null && phase === 'done' && (leavesUnfinished(s) || leavesUnshared());
  };
  /** Only this window can still share it on Q-Share, under the same identifiers. */
  const leavesUnshared = () => shareRef.current != null && !isShareDone(shareRef.current);

  /** Asks before the window closes; nothing is sent while the question is open. */
  const ask = guard.ask;

  const unlistedQuestion = () => {
    const s = sendRef.current;
    if (s && !leavesUnfinished(s))
      return {
        title: t('Leave without Q-Share?'),
        body: t('It is all on Q-Tube, but not everything is shared on Q-Share yet. Once you leave, this window cannot finish that.'),
        confirmLabel: t('Leave'),
        tone: 'danger' as const,
      };
    const sum = s ? summaryOf(s) : null;
    const orphans = sum?.orphans ?? [];
    if (orphans.length) {
      const one = orphans.length === 1;
      return {
        title: one ? t('Leave a listing without its video?') : t('Leave listings without their videos?'),
        body: one
          ? t('The listing of “{title}” is published, but its video file did not go through: it shows on Q-Tube and does not play. Stay to try again, which sends only the file, or to remove the listing. Later, Edit on the video can add the file too.', { title: orphans[0].title })
          : tn(
              orphans.length,
              '{n} listing is published, but its video file did not go through: it shows on Q-Tube and does not play. Stay to try again, which sends only the file, or to remove it. Later, Edit on the video can add the file too.',
              '{n} listings are published, but their video files did not go through: they show on Q-Tube and do not play. Stay to try again, which sends only the files, or to remove them. Later, Edit on the video can add the file too.'
            ),
        confirmLabel: t('Leave'),
        tone: 'danger' as const,
      };
    }
    if (sum?.stopped.length)
      return {
        title: t('Leave a stopped publish unfinished?'),
        body: t('Publishing was stopped after some parts went through. They are on QDN without their data, so they show on Q-Tube and do not open. Stay and press Try again, which sends them again under the same identifiers. Once you leave, this window cannot.'),
        confirmLabel: t('Leave'),
        tone: 'danger' as const,
      };
    const inPlaylist = sum ? sum.playlistWaits > 0 : false;
    if (sum && inPlaylist && !sum.unlisted.length && !sum.unsure)
      return {
        title: t('Leave the playlist unfinished?'),
        body: tn(
          sum.playlistWaits,
          'The playlist is published, but one of its videos is not, so its entry does not open. Stay and press Try again, which publishes it under the same identifiers. Once you leave, this window cannot.',
          'The playlist is published, but {n} of its videos are not, so their entries do not open. Stay and press Try again, which publishes them under the same identifiers. Once you leave, this window cannot.'
        ),
        confirmLabel: t('Leave'),
        tone: 'danger' as const,
      };
    // Published videos the playlist does not list: its request was declined, or it could not be
    // read again. The button names what it sends (DoneView).
    const pl = s?.plan.playlist;
    if (sum && pl && !sum.playlistOk && !sum.unlisted.length && !sum.unsure) {
      const existing = pl.kind === 'existing';
      const button = sum.onlyPlaylist
        ? existing
          ? t('Add to the playlist')
          : t('Publish the playlist')
        : t('Try again');
      const one = sum.listed.length === 1;
      const { title } = pl;
      return {
        title: existing ? t('Leave without adding to the playlist?') : t('Leave without the playlist?'),
        body: existing
          ? one
            ? t('The published video is not added to the playlist “{title}”. Stay and press {button}. Later, Save to… on a video adds it too.', { title, button })
            : t('The published videos are not added to the playlist “{title}”. Stay and press {button}. Later, Save to… on a video adds it too.', { title, button })
          : one
            ? t('The playlist “{title}” is not published with the video yet. Stay and press {button}. Once you leave, this window cannot.', { title, button })
            : t('The playlist “{title}” is not published with the videos yet. Stay and press {button}. Once you leave, this window cannot.', { title, button }),
        confirmLabel: t('Leave'),
        tone: 'danger' as const,
      };
    }
    return {
      title: t('Leave without the listings?'),
      body: inPlaylist
        ? t('Some videos are not listed yet, so they do not show on Q-Tube, and their entries in the playlist do not open. Once you leave, this window cannot publish their listings.')
        : t('Some videos are not listed yet, so they do not show on Q-Tube. Once you leave, this window cannot publish their listings.'),
      confirmLabel: t('Leave'),
      tone: 'danger' as const,
    };
  };

  /**
   * While publishing, what Hub does not do on its own once the window is gone: the listings (two
   * steps), a part still waiting for the network (not sent to Hub yet), the next parts, only the
   * existing playlist's request (the last, on its own), what goes to Q-Share, or nothing.
   */
  const leftToWindow = (): 'listings' | 'waiting' | 'parts' | 'playlist' | 'share' | null => {
    const s = sendRef.current;
    if (sharing) return 'share';
    const after = shareRef.current ? 'share' : null;
    if (s && !s.oneRequest) return 'listings';
    if (s?.waiting) return 'waiting';
    if (!s?.batch) return after;
    // The request still to send first. One on its way (sending, Hub not asked yet: the playlist's
    // turn, its re-read, room on the network) is not sent either: closing now drops it too.
    const next = s.batch.at + (s.sending && !s.pending.length ? 0 : 1);
    if (next >= s.batch.of) return after;
    const playlistLast =
      s.plan.playlist?.kind === 'existing' &&
      !(isUp(s, playlistKey(s.plan)) && playlistCurrent(s, s.plan.videos));
    if (playlistLast && next + 1 === s.batch.of) return 'playlist';
    // Nothing of this run confirmed yet: as before the first request.
    return next > 0 ? 'parts' : after;
  };

  /**
   * An existing playlist's request holds that playlist until Hub is done with it: its editor and
   * "Save to…" wait for it.
   */
  const playlistHeld = () => {
    const pl = sendRef.current?.plan.playlist;
    return holdsPlaylist.current && pl?.kind === 'existing'
      ? ` ${t('Changes to the playlist “{title}” wait until it is done.', { title: pl.title })}`
      : '';
  };

  async function requestClose() {
    if (confirmOpen()) return;
    if (phase === 'publishing') {
      const left = leftToWindow();
      const ok = await ask({
        title: t('Close while publishing?'),
        body:
          (left === 'listings'
            ? t('{host} finishes what you confirmed, but the listings are published from this window once the videos are up. Close it before then and the videos do not show on Q-Tube.', { host: HOST })
            : left === 'waiting'
              ? t('Nothing more goes to {host} until the network confirms earlier transactions, and the rest is sent from this window. Close it now and the rest is not published.', { host: HOST })
              : left === 'parts'
                ? t('{host} finishes the part you confirmed, but the next parts are sent from this window. Close it before then and their videos are not published.', { host: HOST })
                : left === 'playlist'
                  ? t('{host} finishes what you confirmed, but the videos are added to the playlist from this window once they are up. Close it before then and they are not added.', { host: HOST })
                  : left === 'share'
                  ? t('{host} finishes what you confirmed, but the rest is shared on Q-Share from this window. Close it before then and that is not sent.', { host: HOST })
                  : t('{host} finishes what you confirmed. You will not see here whether all of it went through.', { host: HOST })) +
          playlistHeld(),
        confirmLabel: t('Close'),
      });
      if (!ok) return;
    } else if (phase === 'edit' && items.length) {
      const ok = await ask({
        title: allSongs ? t('Discard these songs?') : t('Discard these videos?'),
        body: allSongs
          ? t('The songs you picked and the details you entered are not kept.')
          : t('The videos you picked and the details you entered are not kept.'),
        confirmLabel: t('Discard'),
        tone: 'danger',
      });
      if (!ok) return;
    } else if (leavesUnlisted()) {
      if (!(await ask(unlistedQuestion()))) return;
    }
    onClose();
  }

  /** False once the window is closing or closed: then nothing more is sent. */
  const mayGoOn = guard.mayGoOn;

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    dialogKeyDown(e, dialog.current, () => void requestClose());
  }

  /** Publish as another of your names: it becomes the app's active name too. */
  function pickName(n: string) {
    try {
      setActiveName(n);
    } catch (e) {
      toast.error(t('Could not switch names'), errorText(e));
      return;
    }
    setChosenName(n);
    onNamePicked?.();
    // Your playlists are per name: a chosen one of the other name no longer applies.
    if (playlistSel !== 'none' && playlistSel !== 'new') setPlaylistSel('none');
    setShareForm((f) => (f.collection === 'new' ? f : { ...f, collection: 'none' }));
    toast.info(t('Now publishing as {name}', { name: n }));
  }

  /** What goes along to the Movie or TV Series window. */
  const leaving = (openGenres: boolean): LeftForm => ({
    kind,
    name,
    openGenres,
    videos: carriedVideos(items),
    form: { items, filings, playlist: playlistSel, owner: name, plTitle, plDesc },
  });

  /** The one picked video, when a Rev can be this long and this big. */
  const revFile = () => {
    const [it] = items;
    if (items.length !== 1 || it.phase !== 'ready' || it.song) return null;
    return revVideoProblem({ durationMs: it.duration * 1000, size: it.file.size }) ? null : it;
  };

  /**
   * Another kind of publish. A movie or a series takes along what is here, and a Rev the one video
   * that fits; anything else that would drop them, or a publish under way, asks first.
   * `openGenres`: chosen above the categories, so that list goes on there. `by`: the category it was
   * chosen by.
   */
  async function switchType(to: SwitchType, openGenres = false, by?: number) {
    if (to === kind || confirmOpen()) return;
    if (phase === 'publishing' || preparing) {
      const left = leftToWindow();
      const ok = await ask({
        title: t('Discard what you picked?'),
        body:
          phase !== 'publishing'
            ? // Still being prepared: nothing went to Hub yet.
              t('Publishing stops here. Nothing was sent yet, and the videos you picked are not kept.')
            : (left === 'listings'
                ? t('Publishing stops here. {host} finishes what you confirmed, but the listings of the videos still being sent are not published.', { host: HOST })
                : left === 'waiting'
                  ? t('Publishing stops here. {host} finishes what you confirmed, but the rest, still waiting for the network, is not sent.', { host: HOST })
                  : left === 'parts'
                    ? t('Publishing stops here. {host} finishes the part you confirmed, but the next parts are not sent.', { host: HOST })
                    : left === 'playlist'
                      ? t('Publishing stops here. {host} finishes what you confirmed, but the videos are not added to the playlist.', { host: HOST })
                      : left === 'share'
                      ? t('Publishing stops here. {host} finishes what you confirmed, but the rest is not shared on Q-Share.', { host: HOST })
                      : t('Publishing stops here. {host} finishes what you confirmed.', { host: HOST })) +
              playlistHeld(),
        confirmLabel: t('Discard'),
        tone: 'danger',
      });
      if (!ok) return;
    } else if (to === 'rev' && phase === 'edit' && items.length && !revFile()) {
      const ok = await ask({
        title: t('Discard what you picked?'),
        body: t('A Rev is one video of up to 3 minutes and 100 MB. The videos you picked and the details you entered are not kept.'),
        confirmLabel: t('Discard'),
        tone: 'danger',
      });
      if (!ok) return;
    } else if (leavesUnlisted() && !(await ask(unlistedQuestion()))) return;
    const keeps = phase === 'edit' && !preparing;
    if (to === 'rev') {
      const it = keeps ? revFile() : null;
      onClose();
      const said = it ? [it.title === titleFromFileName(it.file.name) ? '' : it.title.trim(), it.description.trim()] : [];
      openQuickRev(it ? { file: it.file, caption: said.filter(Boolean).join('\n') } : undefined);
      return;
    }
    if (keeps && isVideoKind(to)) {
      setFilings(changeFilings(filings, kind, to, loadPrefs(to), by));
      onSwitchType?.(to);
      return;
    }
    onSwitchType?.(to, keeps ? leaving(openGenres) : { kind: null, name, openGenres });
  }

  // ---------------------------------------------------------------- reading the picked files

  const update = (key: string, patch: Partial<Item>) =>
    dispatchItems({ type: 'update', key, patch });

  /** What is in a song's file. No video is made yet: its picture is still to be chosen. */
  async function takeSong(key: string, file: File, signal: AbortSignal) {
    update(key, { phase: 'checking', progress: 0.1 });
    if (!file.size) throw new Error(t('This file is empty.'));
    if (!(await canMakeSongVideo()))
      throw new Error(
        t('An audio file is published as a video, and this browser cannot make one. Open Q-Tube in the newest Qortal Hub, or publish a video file.')
      );
    const song = await readSong(file, signal);
    update(key, { progress: 0.6 });
    // A cover that cannot be read is none.
    const cover = song.cover && (await imageToCover(song.cover).catch(() => null));
    if (!signal.aborted) dispatchItems({ type: 'song', key, song, cover });
  }

  async function pump() {
    if (running.current) return;
    running.current = true;
    try {
      while (alive.current && queue.current.length) {
        const { key, file } = queue.current.shift()!;
        const ctrl = new AbortController();
        current.current = { key, ctrl };
        try {
          if (isSongFile(file)) {
            await takeSong(key, file, ctrl.signal);
            continue;
          }
          update(key, { phase: 'checking', progress: 0.05 });
          const check = await checkVideo(file);
          if (ctrl.signal.aborted) continue;
          if (check.problem) {
            update(key, { phase: 'failed', problem: check.problem });
            continue;
          }
          update(key, {
            phase: 'reading',
            progress: 0.15,
            warning: check.warning,
          });
          const info = await readVideo(
            file,
            (f) => update(key, { progress: 0.15 + 0.85 * f }),
            ctrl.signal
          );
          dispatchItems({
            type: 'ready',
            key,
            duration: info.duration,
            frames: info.frames,
            cover: bestFrame(info.frames)?.cover ?? null,
            warning: check.warning,
          });
        } catch (e) {
          if ((e as Error).name !== 'AbortError')
            update(key, {
              phase: 'failed',
              problem:
                e instanceof Error ? e.message : t('Could not read this video.'),
            });
        } finally {
          current.current = null;
        }
      }
    } finally {
      running.current = false;
    }
  }

  // Videos carried here that were not read yet (picked in the Movie or TV Series window).
  const carriedIn = useRef(false);
  useEffect(() => {
    if (carriedIn.current) return;
    carriedIn.current = true;
    queue.current = items.filter((i) => i.phase === 'waiting').map((i) => ({ key: i.key, file: i.file }));
    void pump();
    // Once, with what the window opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** `folder`: they are what was in one, where pictures and other files are nothing to speak of. */
  function addFiles(list: FileList | File[] | null | undefined, folder = false) {
    if (phase !== 'edit' || preparing) return;
    const all = Array.from(list ?? []);
    // Subtitle files go to the video their name fits (useMatchedDrafts).
    const subtitles = all.filter(isSubtitleFile);
    if (subtitles.length) void takeSubtitleFiles(subtitles);
    const { videos: usable, skipped } = videoFiles(all.filter((f) => !isSubtitleFile(f)));
    const videos = folder ? usable.slice(0, FOLDER_MAX) : usable;
    if (usable.length > videos.length)
      toast.info(
        t('That is a lot of files'),
        t('The first {n} were taken. Publish the others after them.', { n: FOLDER_MAX })
      );
    if (folder && !videos.length) toast.info(t('There is no audio or video in that folder.'));
    if (subtitles.length && !videos.length && !items.length)
      toast.info(t('Now add the video these subtitles are for.'));
    if (skipped && !folder)
      toast.info(
        tn(skipped, 'One file was skipped', '{n} files were skipped'),
        kind === 'video'
          ? t('Only video files and their subtitles can be published here.')
          : t('Only audio, video and subtitle files can be published here.')
      );
    if (!videos.length) return;
    const added = videos.map(newItem);
    dispatchItems({ type: 'add', items: added });
    queue.current.push(...added.map((i) => ({ key: i.key, file: i.file })));
    setNotice(null);
    setAnnounce(
      added.some(isSong)
        ? added.length === 1
          ? t('{file} added.', { file: added[0].file.name })
          : tn(added.length, '{n} file added.', '{n} files added.')
        : added.length === 1
          ? t('{file} added. Getting thumbnails.', { file: added[0].file.name })
          : tn(added.length, '{n} video added. Getting thumbnails.', '{n} videos added. Getting thumbnails.')
    );
    void pump();
  }

  const dispatch = (a: ItemAction) => {
    edits.current++;
    if (a.type === 'remove') {
      queue.current = queue.current.filter((q) => q.key !== a.key);
      if (current.current?.key === a.key) current.current.ctrl.abort();
    }
    dispatchItems(a);
  };

  function chooseFiles() {
    fileInput.current?.click();
  }

  const hasFiles = (e: DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const dragProps =
    phase === 'edit' && !preparing
      ? {
          onDragEnter: (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            setDragging(true);
          },
          onDragOver: (e: DragEvent) => {
            if (!hasFiles(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          },
          onDragLeave: (e: DragEvent) => {
            if (
              !e.relatedTarget ||
              !(e.currentTarget as Node).contains(e.relatedTarget as Node)
            )
              setDragging(false);
          },
          onDrop: (e: DragEvent) => {
            setDragging(false);
            // Subtitles dropped on a video's own row are taken there.
            if (e.defaultPrevented) return;
            e.preventDefault();
            const folders = droppedFolders(e.dataTransfer);
            if (folders) void folders.then((files) => alive.current && addFiles(files, true));
            else addFiles(e.dataTransfer.files);
          },
        }
      : {
          onDragOver: (e: DragEvent) => e.preventDefault(),
          onDrop: (e: DragEvent) => e.preventDefault(),
        };

  // ---------------------------------------------------------------- publishing

  function focusFirstError() {
    requestAnimationFrame(() =>
      dialog.current
        ?.querySelector<HTMLElement>('[data-pub-invalid="true"]')
        ?.focus()
    );
  }

  const commit = (next: SendState | null) => {
    sendRef.current = next;
    setSend(next);
  };
  const patchSend = (fn: (s: SendState) => SendState) => {
    if (sendRef.current) commit(fn(sendRef.current));
  };

  /** The publish stopped before anything was sent: back to the details, as they were. */
  function backToEdit(text: string, tone: 'info' | 'danger') {
    commit(null);
    setPhase('edit');
    setNotice({ tone, text });
    setAnnounce(text);
  }

  /** Shows how far the publish got. */
  function settle(note?: Notice) {
    const s = sendRef.current;
    if (!s) return;
    commit({ ...s, sending: false, checking: false, preparing: false });
    setPhase('done');
    const sum = summaryOf(s);
    if (sum.uploaded.length) savePrefs(kind, filed);
    if (sum.listed.length) {
      videosChanged();
      void queryClient.invalidateQueries({ queryKey: ['playlists'] });
    }
    void queryClient.invalidateQueries({ queryKey: ['balance'] });
    if (note) setNotice(note);
    setAnnounce(
      note?.text ??
        (sum.complete ? t('Published.') : t('Some parts were not published.'))
    );
  }

  /**
   * Sends one request (`listed`: the videos the playlist in it lists). In two steps, step 1 sends
   * video files and step 2 their listings. Before it, waits until the account has room for these
   * transactions (Core refuses a 26th unconfirmed one). True when the publish goes on.
   */
  async function sendStep(
    plan: PublishPlan,
    step: 1 | 2,
    resources: PublishResource[],
    fresh: boolean,
    listed: PlannedVideo[] = [],
    batch: { at: number; of: number } = { at: 0, of: 1 }
  ): Promise<boolean> {
    if (!(await mayGoOn())) return false;
    const keys = resources.map(resourceKey);
    const listedIds = listed.map((v) => v.metadataId);
    const publicKey = session?.publicKey;
    if (publicKey) {
      const { waitForRoom } = await import(
        '../../lib/subscreen/utils/publishBatches'
      );
      const ok = await waitForRoom(publicKey, resources.length, {
        signal: {
          get cancelled() {
            return !alive.current;
          },
        },
        onWait: () => {
          patchSend((x) => ({ ...x, step, batch, waiting: true, pending: [] }));
          setAnnounce(
            t('Waiting for the network to confirm earlier transactions. This takes about a minute.')
          );
        },
      });
      if (!alive.current) return false;
      patchSend((x) => ({ ...x, waiting: false }));
      if (!ok) {
        if (fresh) {
          backToEdit(
            t('The network is busy confirming earlier transactions. Try again in a few minutes.'),
            'danger'
          );
          return false;
        }
        settle({
          tone: 'danger',
          text: t('The network is busy confirming earlier transactions. Try again in a few minutes.'),
        });
        return false;
      }
      if (!(await mayGoOn())) return false;
    }
    // What QDN lists now under an identifier published over before (what a Stop took back, the
    // placeholders "Remove the listing" published) is not this publish. Its time comes from the
    // node's clock, as this publish's will: the device's clock can be off (staleAfterReading).
    const stale = sendRef.current?.staleUntil ?? {};
    const over = resources.filter((r) => stale[resourceKey(r)] != null);
    if (over.length) {
      const rows = await Promise.all(over.map(listedVersion));
      if (!alive.current) return false;
      patchSend((x) => ({
        ...x,
        staleUntil: staleAfterReading(
          x,
          Object.fromEntries(over.map((r, i) => [resourceKey(r), rows[i]]))
        ),
      }));
      if (!(await mayGoOn())) return false;
    }
    const s = sendRef.current!;
    // Earlier progress of what is sent again is dropped, so "waiting for your OK" shows again.
    commit({
      ...s,
      step,
      batch,
      waiting: false,
      preparing: false,
      pending: keys,
      sending: true,
      checking: false,
      statuses: omit(s.statuses, keys),
      failed: omit(s.failed, keys),
      unsure: s.unsure.filter((k) => !keys.includes(k)),
    });
    const at = { part: batch.at + 1, parts: batch.of, host: HOST };
    setAnnounce(
      batch.of > 1
        ? s.oneRequest
          ? t('Publishing (part {part} of {parts}). Confirm in {host}.', at)
          : step === 1
            ? t('Step 1 of 2: publishing the video files (part {part} of {parts}). Confirm in {host}.', at)
            : t('Step 2 of 2: publishing the listings (part {part} of {parts}). Confirm in {host}.', at)
        : s.oneRequest
          ? t('Publishing. Confirm in {host}.', { host: HOST })
          : step === 1
            ? t('Step 1 of 2: publishing the video files. Confirm in {host}.', { host: HOST })
            : t('Step 2 of 2: publishing the listings. Confirm in {host}.', { host: HOST })
    );
    const outcome = await publishResources(resources, (key, st) =>
      patchSend((x) => ({ ...x, statuses: { ...x.statuses, [key]: st } }))
    );
    if (!alive.current) return false;
    const after = afterRequest(sendRef.current!, keys, outcome, listedIds);
    if (after.end === 'next') {
      commit(after.send);
      return true;
    }
    if (after.end === 'cancelled') {
      commit(after.send);
      // Stopped in GO after some of it went through: on QDN without their data until sent again.
      if (after.taken.length) {
        settle({
          tone: 'warning',
          text: t('Publishing was stopped after some parts went through. Try again to finish them under the same identifiers.'),
        });
        return false;
      }
      // Only the first request of a new publish goes back to the details when it is declined.
      if (fresh) {
        backToEdit(t('Publishing was cancelled. Nothing was published.'), 'info');
        return false;
      }
      settle({
        tone: 'info',
        text:
          step === 2
            ? t('The listings were not published, so the sent videos do not show on Q-Tube yet.')
            : t('Publishing was cancelled.'),
      });
      return false;
    }
    if (fresh && after.refused) {
      backToEdit(after.message, 'danger');
      return false;
    }
    commit(after.send);
    settle({
      tone: 'danger',
      text: after.timedOut
        ? t('{host} did not answer in time. It may still be publishing: wait a few minutes, then press Check again.', { host: HOST })
        : after.message,
    });
    return false;
  }

  const commitShare = (next: ShareState | null) => {
    shareRef.current = next;
    setShare(next);
  };

  /** Shares it on Q-Share too, once all of it is on Q-Tube: what is not up there yet. */
  async function shareToo() {
    const s = shareRef.current;
    if (!alive.current || !s || s.busy || isShareDone(s)) return;
    setSharing(true);
    setPhase('publishing');
    setNotice(null);
    setAnnounce(t('Sharing on Q-Share. Confirm in {host}.', { host: HOST }));
    const publicKey = session?.publicKey;
    try {
      await sendShares({
        get: () => shareRef.current!,
        set: commitShare,
        mayGoOn,
        room: async (n, onWait) => {
          if (!publicKey) return true;
          const { waitForRoom } = await import('../../lib/subscreen/utils/publishBatches');
          return waitForRoom(publicKey, n, {
            onWait,
            signal: {
              get cancelled() {
                return !alive.current;
              },
            },
          });
        },
        publish: publishResources,
        lookUp: alreadyOnQdn,
        collectionNow,
        onCollection: (identifier, body) => {
          rememberCollection(s.plan.name, identifier, body);
          void queryClient.invalidateQueries({ queryKey: ['qshare', 'collections'] });
        },
      });
    } catch (e) {
      commitShare({ ...shareRef.current!, busy: null, pending: [], note: { tone: 'danger', text: errorText(e) } });
    }
    if (!alive.current) return;
    const end = shareRef.current!;
    setSharing(false);
    setPhase('done');
    if (end.note) setNotice(end.note);
    void queryClient.invalidateQueries({ queryKey: ['balance'] });
    // Music lists the albums of Q-Share: once it has read them, it reads them again.
    if (kind === 'music')
      void import('../../lib/music/store').then((m) => {
        if (m.useMusicLists.getState().at.qshare) void m.refreshMusic();
      });
    setAnnounce(end.note?.text ?? (isShareDone(end) ? t('Shared on Q-Share.') : t('Some parts were not published.')));
  }

  /** Publishes, and goes on to Q-Share when nothing is missing on Q-Tube. */
  async function runAll(plan: PublishPlan, fresh: boolean) {
    await run(plan, fresh);
    const s = sendRef.current;
    if (alive.current && s && summaryOf(s).complete) await shareToo();
  }

  /** Runs `job` in the playlist's turn: after the changes "Save to…" is still making to it. */
  async function inPlaylistTurn(plan: PublishPlan, identifier: string, job: () => Promise<void>) {
    await svc.inPlaylistOrder(plan.name, identifier, async () => {
      holdsPlaylist.current = true;
      try {
        await job();
      } finally {
        holdsPlaylist.current = false;
      }
    });
  }

  /**
   * Publishes what is not up yet. `fresh` is the first try from the details. In one confirmation
   * per request (at most 20 resources): each video's file, listing and subtitles, then the
   * playlist. A listing that went through without its file is sent again as just that file.
   */
  async function run(plan: PublishPlan, fresh: boolean) {
    if (fresh) commit(newSendState(plan));
    setPhase('publishing');
    setNotice(null);
    let s = sendRef.current!;
    if (s.unsure.length) {
      if (!(await mayGoOn())) return;
      const all = plan.videos.flatMap((v) => [v.video, v.document, ...v.subtitles]);
      const unsure = all.filter((r) => s.unsure.includes(resourceKey(r)));
      commit({ ...s, checking: true, pending: [] });
      setAnnounce(t('Checking what is already on QDN.'));
      // What was published under these identifiers before (a placeholder, a stopped publish) is not this.
      const checked = await alreadyOnQdn(unsure, s.staleUntil);
      if (!alive.current) return;
      const found = [...checked.found];
      s = sendRef.current!;
      commit({
        ...s,
        checking: false,
        unsure: checked.unknown,
        statuses: { ...s.statuses, ...processed(found) },
        failed: omit(s.failed, found),
      });
      // The node could not say for some: sending them now could publish (and charge for) them twice.
      if (checked.unknown.length) {
        settle({
          tone: 'danger',
          text: t('Your node could not say what is already on QDN, so nothing was sent again. Wait a moment, then press Check again.'),
        });
        return;
      }
    }
    s = sendRef.current!;
    const twoSteps = needsTwoSteps(s, publicNode === true);
    commit({ ...s, oneRequest: !twoSteps });
    if (twoSteps) return runTwoSteps(plan, fresh);
    const requests = requestsAtOnce(sendRef.current!);
    const pl = plan.playlist;
    const plKey = playlistKey(plan);
    for (const [i, planned] of requests.entries()) {
      const first = fresh && i === 0;
      const at = { at: i, of: requests.length };
      const before = requests.slice(0, i);
      if (!pl || !planned.some((r) => resourceKey(r) === plKey)) {
        const { batch } = asSent(sendRef.current!, planned, before);
        if (!(await sendStep(plan, 1, batch, first, [], at))) return;
        continue;
      }
      // The playlist's request (the last), after the changes "Save to…" is still making to it and
      // before the next one. Shown as being made ready: nothing is sent to Hub yet.
      patchSend((x) => ({ ...x, sending: true, preparing: true, pending: [], batch: at }));
      await inPlaylistTurn(plan, pl.identifier, async () => {
        let held = planned;
        if (pl.kind === 'existing')
          try {
            // Read again now: it can have changed since the publish was prepared.
            refreshPlaylist(plan, (await svc.playlistBodyNow(plan.name, pl.identifier)).doc);
          } catch (e) {
            // The rest goes without it.
            patchSend((x) => ({ ...x, failed: { ...x.failed, [plKey]: errorText(e) } }));
            held = planned.filter((r) => resourceKey(r) !== plKey);
          }
        const { batch, listed } = asSent(sendRef.current!, held, before);
        if (batch.length && !(await sendStep(plan, 1, batch, first, listed, at))) return;
        settle();
        const r = batch.find((x) => resourceKey(x) === plKey);
        const now = sendRef.current;
        if (!r || !now || !isUp(now, plKey) || !playlistCurrent(now, listed)) return;
        svc.rememberPlaylist(plan.name, pl.identifier, playlistBody(plan, listed), { title: r.title ?? '', description: r.description ?? '' });
        playlistChanged(plan.name, pl.identifier);
      });
      return;
    }
    settle();
  }

  /**
   * Two steps, when a public node may refuse a file: first the video files, then the listings of
   * the videos that are up (and the playlist, listing all of them).
   */
  async function runTwoSteps(plan: PublishPlan, fresh: boolean) {
    const files = fileRequests(sendRef.current!);
    for (const [i, batch] of files.entries()) {
      // Only the first request of a new publish goes back to the details when it is declined.
      const first = fresh && i === 0;
      if (!(await sendStep(plan, 1, batch, first, [], { at: i, of: files.length })))
        return;
    }
    const s = sendRef.current!;
    // Listings only for videos whose file is on QDN; picks of videos whose file is not are left out.
    const uploaded = filesUp(s);
    const pl = plan.playlist;
    const plKey = playlistKey(plan);
    const list = playlistDue(s) ? pl : null;
    /** Sends the listings and then, with `add`, the playlist that names them. */
    const sendListings = async (add: boolean) => {
      const listings = listingRequests(sendRef.current!, add);
      for (const [i, batch] of listings.entries())
        if (
          !(await sendStep(plan, 2, batch, false, uploaded, {
            at: i,
            of: listings.length,
          }))
        )
          return;
      settle();
    };
    if (!list) return sendListings(false);
    // After the changes "Save to…" is still making to this playlist, and before the next one.
    patchSend((x) => ({ ...x, checking: true, pending: [] }));
    await inPlaylistTurn(plan, list.identifier, async () => {
      if (list.kind === 'existing')
        try {
          // Read again now: it can have changed while the files were sent.
          refreshPlaylist(plan, (await svc.playlistBodyNow(plan.name, list.identifier)).doc);
        } catch (e) {
          patchSend((x) => ({ ...x, checking: false, failed: { ...x.failed, [plKey]: errorText(e) } }));
          return sendListings(false);
        }
      patchSend((x) => ({ ...x, checking: false }));
      const r = playlistResource(plan, uploaded);
      await sendListings(true);
      const now = sendRef.current;
      if (!now || !isUp(now, plKey) || !playlistCurrent(now, uploaded)) return;
      svc.rememberPlaylist(plan.name, list.identifier, playlistBody(plan, uploaded), { title: r.title ?? '', description: r.description ?? '' });
      playlistChanged(plan.name, list.identifier);
    });
  }

  /**
   * Makes the videos of the songs, one after the other. One that fails says so on its card, and the
   * others go on: they are kept for the next try. Null when nothing can be sent yet.
   */
  async function makeSongs(songs: SongItem[]): Promise<Map<string, SongVideo> | null> {
    const ctrl = new AbortController();
    songWork.current = ctrl;
    const made = new Map<string, SongVideo>();
    songs.forEach((i) => i.trouble && update(i.key, { trouble: null }));
    try {
      for (const [n, song] of songs.entries()) {
        const show = (part: number) => {
          const done = Math.floor(100 * part) / 100;
          setMaking((m) =>
            m?.key === song.key && m.done === done
              ? m
              : { key: song.key, done, all: (n + done) / songs.length }
          );
        };
        show(0);
        try {
          made.set(song.key, await songVideo(song, { signal: ctrl.signal, onProgress: show }));
        } catch (e) {
          if (ctrl.signal.aborted) break;
          update(song.key, { trouble: errorText(e) });
        }
      }
    } finally {
      songWork.current = null;
      if (alive.current) setMaking(null);
    }
    if (!alive.current) return null;
    if (ctrl.signal.aborted) {
      // The Cancel button is gone: focus stays in the window.
      dialog.current?.focus({ preventScroll: true });
      setNotice({ tone: 'info', text: t('Stopped. Nothing was published.') });
      return null;
    }
    const failed = songs.length - made.size;
    if (!failed) return made;
    setNotice({
      tone: 'danger',
      songs: true,
      text:
        failed === ready.length
          ? t('No video could be made, so nothing was published.')
          : tn(
              failed,
              '{n} video could not be made, so nothing was published yet. Remove it to publish the others, or press Publish to try again.',
              '{n} videos could not be made, so nothing was published yet. Remove them to publish the others, or press Publish to try again.'
            ),
    });
    focusFirstError();
    return null;
  }

  async function publish() {
    if (preparing || processing || phase !== 'edit') return;
    if (!session) {
      setNotice({ tone: 'info', text: t('Sign in with {host} to publish.', { host: HOST }) });
      return;
    }
    if (!name) {
      setNotice({
        tone: 'warning',
        text: noNameText(t('Publishing needs a Qortal name. Register one in {host}, then come back.', { host: HOST })),
      });
      return;
    }
    if (!ready.length) {
      setNotice({
        tone: 'danger',
        text: t('None of these files can be published. Remove them and pick others.'),
      });
      return;
    }
    const missing =
      ready.some((i) => !i.title.trim() || needsPicture(i) || (i.link.trim() && !normalizeLink(i.link).ok)) ||
      noCategory ||
      (playlistSel === 'new' && !plTitle.trim()) ||
      shareLacks(kind, ready, shareForm);
    if (missing) {
      setShowErrors(true);
      if (playlistSel === 'new' && !plTitle.trim()) setMore(true);
      setAnnounce(t('Some details are missing.'));
      focusFirstError();
      return;
    }
    const need = draftsNeed(subFiles);
    if (need) {
      setShowErrors(true);
      setNotice({ tone: 'danger', text: need, subtitles: true });
      focusFirstError();
      return;
    }
    setPreparing(true);
    setNotice(null);
    const clipsAsked = clipsToPublish(filmed);
    const subsAtStart = subDrafts();
    const editsAtStart = edits.current;
    // The Publish button is disabled now: focus stays in the window, so Escape still works.
    dialog.current?.focus({ preventScroll: true });
    setAnnounce(t('Getting the videos ready to publish.'));
    try {
      // First: it can take minutes, and the playlist is read as it is after them.
      const songs = await makeSongs(ready.filter(isReadSong));
      if (!songs) return;
      let playlist: PlaylistChoice = { kind: 'none' };
      if (playlistSel === 'new')
        playlist = {
          kind: 'new',
          title: plTitle,
          description: plDesc,
          // The first video's, once it is known.
          cover: '',
        };
      else if (playlistSel !== 'none') {
        const { doc } = await svc.playlistBodyNow(name, playlistSel);
        if (!doc || !Array.isArray(doc.videos))
          throw new Error(t('Could not read that playlist. Try again in a moment.'));
        playlist = { kind: 'existing', identifier: playlistSel, doc };
      }
      const clips = await clipsAsked;
      const videos: VideoInput[] = await Promise.all(
        ready.map(async (i) => ({
          title: i.title,
          description: i.description,
          link: linkOf(i.link),
          ...(songs.get(i.key) ?? {
            file: i.file,
            cover: i.cover!,
            extracts: i.frames.length
              ? i.frames.map((f) => f.extract)
              : await coverToExtracts(i.cover!),
            duration: i.duration,
            hoverClip: clips.get(i.file),
          }),
        }))
      );
      if (!alive.current) return;
      // The same identifiers on every try while the window is open: the id and code drawn when
      // the video was added, the slug from its title at the first publish.
      const keysOf = (i: Item): VideoKeys => {
        let keys = videoKeys.current.get(i.key);
        if (!keys) {
          keys = {
            ...i.keys,
            identifier: `${VIDEO_BASE}${slugOf(i.title.trim())}_${i.keys.id}`,
          };
          videoKeys.current.set(i.key, keys);
        }
        return keys;
      };
      ready.forEach((i, k) => {
        videos[k].keys = keysOf(i);
      });
      setFixedKeys(Object.fromEntries(videoKeys.current));
      // Picks of videos of this publish point at their listing keys now; picks of videos that
      // cannot be published are dropped.
      ready.forEach((i, k) => {
        const self = `${videos[k].keys!.identifier}_metadata`;
        const picks: WatchNextRef[] = [];
        for (const p of i.watchNext) {
          const local = localItemOf(items, p);
          const ref = local
            ? ready.includes(local)
              ? {
                  service: 'DOCUMENT' as const,
                  name,
                  identifier: `${keysOf(local).identifier}_metadata`,
                }
              : null
            : p;
          if (
            ref &&
            ref.identifier !== self &&
            !picks.some(
              (x) =>
                x.identifier === ref.identifier &&
                x.name.toLowerCase() === ref.name.toLowerCase()
            )
          )
            picks.push(ref);
        }
        videos[k].watchNext = picks.slice(0, 2);
      });
      if (playlist.kind === 'new') {
        playlist.cover = videos[0].cover;
        playlistKeys.current ??= newPlaylistKeys(plTitle);
        playlist.keys = playlistKeys.current;
      }
      const plan = await fitPlan(
        (vs, pl) =>
          buildPlan({
            name,
            videos: vs,
            category: category!,
            subcategory: filed.subcategory ?? null,
            genres: filed.genres,
            playlist: pl,
          }),
        videos,
        playlist
      );
      // The subtitle files of each video, under identifiers drawn when they were picked.
      for (const [k, v] of plan.videos.entries()) {
        v.subtitles = await Promise.all(
          inSendOrder(draftsFor(ready[k].file, subsAtStart)).map((d) =>
            subtitleResource(d, { name, video: { name, identifier: v.identifier } })
          )
        );
        const big = publicNode === true ? v.subtitles.find(tooLargeForPublicNode) : undefined;
        if (big)
          throw new Error(
            t('The subtitles {title} are too large for a public node (about 330 KB of text at most). Remove them or publish from a Qortal node of your own.', { title: big.title ?? '' })
          );
      }
      const shares = shareForm.on
        ? await planShares({ name, kind, filed, items: ready, videos: plan.videos, form: shareForm })
        : null;
      // Closing the window while this was prepared cancels it: nothing is sent.
      if (!(await mayGoOn())) return;
      // A thumbnail still being made can land after the click: send nothing that is out of date.
      if (edits.current !== editsAtStart || subDrafts() !== subsAtStart) {
        setNotice({
          tone: 'info',
          text: t('The details changed while they were prepared. Check them, then press Publish again.'),
        });
        return;
      }
      setCovers(
        Object.fromEntries(
          plan.videos.map((v, k) => [v.identifier, videos[k].cover])
        )
      );
      commitShare(shares && newShareState(shares));
      saveShareForm(kind, shares);
      setPreparing(false);
      await runAll(plan, true);
    } catch (e) {
      if (!alive.current) return;
      setNotice({
        tone: 'danger',
        text:
          e instanceof Error ? e.message : t('Could not get the videos ready.'),
      });
    } finally {
      if (alive.current) setPreparing(false);
    }
  }

  function retryFailed() {
    const s = sendRef.current;
    if (!s || s.sending || s.checking) return;
    void runAll(s.plan, false);
  }

  /** Removes listings published without their file, after asking: one more request for each. */
  async function removeOrphans() {
    const s = sendRef.current;
    if (!s || s.sending || s.checking || removing) return;
    const orphans = summaryOf(s).orphans;
    if (!orphans.length) return;
    const one = orphans.length === 1;
    // The playlist is not changed: an entry it has for one of them stays, and does not open.
    const pl = s.plan.playlist;
    const inPlaylist =
      pl && isUp(s, playlistKey(s.plan))
        ? orphans.filter((v) => s.listedInPlaylist?.includes(v.metadataId)).length
        : 0;
    const ok = await ask({
      title: one ? t('Remove the listing?') : tn(orphans.length, 'Remove {n} listing?', 'Remove {n} listings?'),
      body: [
        one
          ? t('Empty placeholders are published over the listing of “{title}” and its video, which is how Q-Tube deletes videos. {host} asks once, for two small publish fees.', { title: orphans[0].title, host: HOST })
          : t('Empty placeholders are published over these listings and their videos, which is how Q-Tube deletes videos. {host} asks once for each, for two small publish fees.', { host: HOST }),
        inPlaylist && pl
          ? inPlaylist === 1
            ? t('Its entry in the playlist “{title}” stays and does not open until Try again publishes it anew.', { title: pl.title })
            : t('Their entries in the playlist “{title}” stay and do not open until Try again publishes them anew.', { title: pl.title })
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: one ? t('Remove the listing') : t('Remove them'),
      tone: 'danger',
    });
    if (!ok || !alive.current) return;
    setRemoving(true);
    let removed = 0;
    let unanswered = false;
    const someRemoved = () => tn(orphans.length, '{removed} of {n} listings removed', '{removed} of {n} listings removed', { removed });
    try {
      for (const v of orphans) {
        // As sendStep: Core refuses an account's 26th unconfirmed transaction, which could take
        // one placeholder and refuse the other.
        if (session?.publicKey) {
          const { waitForRoom } = await import('../../lib/subscreen/utils/publishBatches');
          const room = await waitForRoom(session.publicKey, 2, {
            signal: {
              get cancelled() {
                return !alive.current;
              },
            },
            onWait: () =>
              setAnnounce(t('Waiting for the network to confirm earlier transactions. This takes about a minute.')),
          });
          if (!alive.current) return;
          if (!room) {
            toast.error(t('Could not remove the listing'), t('The network is busy confirming earlier transactions. Try again in a few minutes.'));
            return;
          }
        }
        if (!(await mayGoOn())) return;
        const reported = new Set<string>();
        const out = await publishResources(
          svc.videoPlaceholders(s.plan.name, v.metadataId, v.video.identifier),
          (k, st) => {
            if (st.processed) reported.add(k);
          }
        );
        const cur = sendRef.current;
        if (!alive.current || !cur) return;
        const { send: next, removed: gone, unsure } = afterRemoval(cur, v, out, (k) => reported.has(k));
        commit(next);
        if (gone) {
          removed += 1;
          // Gone from every list on this device at once (the node can list it for a few minutes).
          markGone(s.plan.name, v.metadataId);
          svc.forgetListing(s.plan.name, v.metadataId);
        }
        // The listing gone and only its file's placeholder refused: that file never went through,
        // so this one is removed all the same, and the next goes on. Not after a Stop in GO: the
        // user meant to stop, and the next removal would ask (and charge) again at once.
        if (out.ok || (gone && !unsure && !out.cancelled)) continue;
        if (out.cancelled) {
          if (removed) toast.info(someRemoved(), t('You stopped the rest.'));
          return;
        }
        if (unsure) {
          unanswered = true;
          toast.error(t('No answer for the removal'), t('{host} did not answer in time. Try again publishes the listing anew, with its video file.', { host: HOST }));
        } else
          toast.fail(
            removed ? someRemoved() : t('Could not remove the listing'),
            // The node's own reason, when the host passed it on.
            Object.values(out.failed)[0] || out.message
          );
        return;
      }
      toast.success(one ? t('Listing removed') : t('Listings removed'), t('It can take a few minutes to disappear everywhere.'));
    } finally {
      if (removed) void queryClient.invalidateQueries({ queryKey: ['feed'] });
      if (alive.current) {
        setRemoving(false);
        // The Remove button was disabled, and is gone once it worked: focus stays in the window.
        heading.current?.focus({ preventScroll: true });
        setAnnounce(
          removed === orphans.length
            ? one
              ? t('Listing removed. Try again publishes it anew, with the video file.')
              : t('Listings removed. Try again publishes them anew, with the video files.')
            : unanswered
              ? t('No answer yet for the removal. Try again publishes the listing anew, with its video file.')
              : removed
                ? tn(orphans.length, '{removed} of {n} listings removed.', '{removed} of {n} listings removed.', { removed })
                : t('The listing was not removed.')
        );
      }
    }
  }

  async function uploadAnother() {
    if (leavesUnlisted() && !(await ask(unlistedQuestion()))) return;
    queue.current = [];
    current.current?.ctrl.abort();
    dispatchItems({ type: 'reset' });
    clearDrafts();
    commit(null);
    // The next ones can go into the collection made just now.
    const into = shareRef.current?.listed ? shareRef.current.plan.collection : null;
    setShareForm((f) => ({
      ...f,
      mode: null,
      titles: {},
      newTitle: null,
      ...(into ? { collection: into.identifier, collectionTitle: into.title } : {}),
    }));
    commitShare(null);
    videoKeys.current = new Map();
    setFixedKeys({});
    playlistKeys.current = null;
    setCovers({});
    setPhase('edit');
    setShowErrors(false);
    setNotice(null);
    setPlaylistSel('none');
    setPlTitle('');
    setPlDesc('');
  }

  /** Leaves the window for another page, asking first as closing does. */
  async function leaveTo(path: string) {
    if (confirmOpen()) return;
    if (leavesUnlisted() && !(await ask(unlistedQuestion()))) return;
    navigate(path);
    onClose();
  }

  function watch(metadataId: string) {
    if (send) void leaveTo(watchPath(send.plan.name, metadataId));
  }

  async function openClassic() {
    if (!onClassic || confirmOpen()) return;
    // Through ask(): a publish being prepared waits for the answer and stops if the window goes.
    if (
      items.length &&
      !(await ask({
        title: t('Open the classic editor?'),
        body: t('The videos you picked here are not carried over.'),
        confirmLabel: t('Open it'),
      }))
    )
      return;
    onClassic();
  }

  // ---------------------------------------------------------------- views

  const account = !session ? (
    <div className="pub-note info">
      <Info aria-hidden="true" />
      <div>
        {t('Sign in with {host} to publish.', { host: HOST })}{' '}
        <button
          type="button"
          className="pub-link"
          onClick={() => void signIn()}
        >
          {t('Sign in')}
        </button>
      </div>
    </div>
  ) : !name ? (
    <div className="pub-note warning">
      <AlertTriangle aria-hidden="true" />
      <div>
        {noNameText(
          t('Publishing needs a Qortal name. Register one in {host}, then come back.', { host: HOST })
        )}
      </div>
    </div>
  ) : (
    <div className="pub-as">
      <span className="pub-as-label">{t('Publish as')}</span>
      <NameSwitch
        value={name}
        names={names}
        primary={session.primaryName}
        recent={recentNames}
        onChange={pickName}
        disabled={preparing || phase !== 'edit'}
      />
    </div>
  );

  // What each picked video's listing will be called, and the others offered as its picks.
  const listingKeyOf = (it: Item): WatchNextRef | null =>
    name ? itemListingKey(it, name, fixedKeys[it.key]) : null;
  const localOf = (it: Item): WatchNextLocal[] =>
    items
      .filter((o) => o !== it && o.phase !== 'failed')
      .flatMap((o) => {
        const ref = listingKeyOf(o);
        return ref
          ? [
              {
                ref,
                title: o.title.trim() || o.file.name,
                poster: o.cover ?? undefined,
              },
            ]
          : [];
      });
  /** For a card whose options are open (asked only then: it goes through every picked video). */
  const picksOf = (it: Item): ItemPicks => ({
    // A video of this publish goes by its listing key as it is now: its title, or the name, may
    // have changed since it was picked.
    value: it.watchNext.map((p) => {
      const local = localItemOf(items, p);
      return (local && listingKeyOf(local)) || p;
    }),
    self: listingKeyOf(it),
    local: localOf(it),
  });

  // Video's own list of files stays one of videos, unless there is a song already. Android greys out
  // endings it does not know: in GO only the types count, and no subtitles are listed.
  const songsToo = kind !== 'video' || items.some(isSong);
  const accept = isGo()
    ? `video/*${songsToo ? ',audio/*' : ''}`
    : `video/*,${songsToo ? `${SONG_ACCEPT},` : ''}${SUBTITLE_ACCEPT}`;

  const done = view === 'done' && send ? summaryOf(send) : null;
  const singleDone =
    done && done.total === 1 && done.complete ? send!.plan.videos[0] : null;
  const playlistDone =
    done && send!.plan.playlist && done.uploaded.length && done.playlistOk
      ? send!.plan.playlist
      : null;

  const headingText =
    view === 'pick'
      ? onSwitchType
        ? t('Publish')
        : t('Publish videos')
      : view === 'details'
        ? items.length > 1
          ? allSongs
            ? tn(items.length, '{n} song', '{n} songs')
            : tn(items.length, '{n} video', '{n} videos')
          : allSongs
            ? t('Song details')
            : t('Video details')
        : view === 'publishing'
          ? t('Publishing')
          : t('Done');

  return createPortal(
    <div
      className={clsx('pub-backdrop', dragging && 'dragging')}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (view === 'pick') onClose();
        else if (view === 'done') void requestClose();
      }}
      {...dragProps}
    >
      <div
        ref={dialog}
        className={clsx('pub', `is-${view}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className="pub-head">
          <h2 id={titleId} ref={heading} tabIndex={-1}>
            {headingText}
          </h2>
          {onSwitchType && (
            <TypeSwitch value={kind} onChange={(to) => void switchType(to)} />
          )}
          <button
            type="button"
            className="pub-close"
            aria-label={t('Close')}
            onClick={() => void requestClose()}
          >
            <X aria-hidden="true" />
          </button>
        </header>

        <div ref={body} className="pub-body" tabIndex={-1}>
          {notice && !(notice.subtitles && !draftsNeed(subFiles)) && !(notice.songs && !items.some((i) => i.trouble)) && !(name && notice.text === tr(NAMES_UNREAD)) && (
            <div className={clsx('pub-note', notice.tone)} role="alert">
              {notice.tone === 'info' ? (
                <Info aria-hidden="true" />
              ) : (
                <AlertTriangle aria-hidden="true" />
              )}
              <div>{notice.text}</div>
              <button
                type="button"
                className="pub-note-x"
                aria-label={t('Dismiss')}
                onClick={() => setNotice(null)}
              >
                <X aria-hidden="true" />
              </button>
            </div>
          )}

          {view === 'pick' && (
            <div className="pub-pick">
              <div className={clsx('pub-drop', dragging && 'over')}>
                <span className="pub-drop-icon" aria-hidden="true">
                  <CloudUpload />
                </span>
                <p className="pub-drop-title">{tr(PICK_TEXT[kind].title)}</p>
                <p className="pub-hint">{tr(PICK_TEXT[kind].files)}</p>
                {PICK_TEXT[kind].about && <p className="pub-hint">{tr(PICK_TEXT[kind].about)}</p>}
                <button
                  ref={chooseBtn}
                  type="button"
                  className="btn btn-primary btn-lg pub-choose"
                  onClick={chooseFiles}
                >
                  {t('Choose files')}
                </button>
                {kind !== 'video' && !isGo() && (
                  <button
                    type="button"
                    className="btn btn-ghost pub-folder"
                    onClick={() => folderInput.current?.click()}
                  >
                    <FolderOpen aria-hidden="true" />
                    {kind === 'music' ? t('Choose a folder with albums') : t('Choose a folder')}
                  </button>
                )}
              </div>
              {account}
              <p className="pub-fineprint">
                {t('Videos are public on the Qortal network once published. H.265 (HEVC) and MKV files do not play in browsers.')}
                {onClassic && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="pub-link"
                      onClick={() => void openClassic()}
                    >
                      {t('Link a video already on QDN')}
                    </button>
                  </>
                )}
              </p>
            </div>
          )}

          {view === 'details' && (
            <>
              {tooBigForPublicNode > 0 && (
                <div className="pub-note warning">
                  <AlertTriangle aria-hidden="true" />
                  <div>
                    {items.length === 1
                      ? t('You are connected through a public node. Public nodes may refuse files over 1 MB, so this video may not publish. A Qortal node of your own takes large videos.')
                      : tn(
                          tooBigForPublicNode,
                          'You are connected through a public node. Public nodes may refuse files over 1 MB, so one of these videos may not publish. A Qortal node of your own takes large videos.',
                          'You are connected through a public node. Public nodes may refuse files over 1 MB, so {n} of these videos may not publish. A Qortal node of your own takes large videos.'
                        )}
                  </div>
                </div>
              )}
              {session && name && account}
              <SubsTray videos={subVideos} />
              {/* Locked while the publish is prepared: it sends the details as they were. */}
              <fieldset className="pub-lock" disabled={preparing}>
                <ul className="pub-items">
                  {items.map((it, i) => (
                    <ItemCard
                      key={it.key}
                      item={it}
                      index={i}
                      count={items.length}
                      showErrors={showErrors}
                      making={making?.key === it.key ? making.done : null}
                      dispatch={dispatch}
                      onError={(m) => toast.error(t('Thumbnail'), m)}
                      owner={name}
                      picksOf={picksOf}
                    />
                  ))}
                </ul>

                <section
                  className="pub-shared"
                  aria-labelledby={`${ids}-shared`}
                >
                  <h3 id={`${ids}-shared`} className="sr-only">
                    {items.length > 1 ? t('For all videos') : t('More details')}
                  </h3>
                  {kind === 'podcast' && (
                    <div className="pub-field">
                      <span className="pub-field-name">{tc('a podcast or an interview', 'What it is')}</span>
                      <TalkChoice
                        value={talkOf(filed)}
                        topics={chosenGenres(filed, kind).length}
                        onChange={(talk) => setFiled(filedWith(filed, kind, chosenGenres(filed, kind), talk))}
                      />
                    </div>
                  )}
                  <div className="pub-field">
                    <label htmlFor={`${ids}-cat`}>
                      {GENRE_WORDS[kind].title}
                      {(items.length > 1 || kind !== 'video') && (
                        <span className="pub-optional">
                          {' '}
                          {kind === 'video' ? t('for all videos') : items.length > 1 ? t('optional for all videos') : t('optional')}
                        </span>
                      )}
                    </label>
                    <GenreField
                      id={`${ids}-cat`}
                      value={filed}
                      kind={onSwitchType && kind}
                      kinds={!onSwitchType}
                      onKind={
                        onSwitchType &&
                        ((k, by) => void switchType(k, true, by))
                      }
                      startOpen={openGenres}
                      required={kind === 'video'}
                      invalid={Boolean(categoryError)}
                      describedBy={
                        categoryError ? `${ids}-cat-err` : undefined
                      }
                      onChange={setFiled}
                    />
                    {categoryError && (
                      <p id={`${ids}-cat-err`} className="pub-error">
                        {categoryError}
                      </p>
                    )}
                  </div>

                  <ShareFields
                    kind={kind}
                    items={publishable}
                    name={name}
                    form={shareForm}
                    onChange={setShareForm}
                    showErrors={showErrors}
                  />

                  <button
                    type="button"
                    className={clsx('pub-more', more && 'open')}
                    aria-expanded={more}
                    aria-controls={moreId}
                    onClick={() => setMore((m) => !m)}
                  >
                    <span>{t('More options')}</span>
                    <span className="pub-more-sum">
                      {playlistSel !== 'none' && t('playlist')}
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  {more && (
                    <div id={moreId} className="pub-more-body">
                      <div className="pub-field">
                        <label htmlFor={`${ids}-pl`}>
                          {t('Add to a playlist')}{' '}
                          <span className="pub-optional">{t('optional')}</span>
                        </label>
                        <select
                          id={`${ids}-pl`}
                          className="select"
                          value={playlistSel}
                          onChange={(e) => setPlaylistSel(e.target.value)}
                        >
                          <option value="none">{t('No playlist')}</option>
                          <option value="new">{t('New playlist…')}</option>
                          {(playlists.data ?? []).length > 0 && (
                            <optgroup label={t('Your playlists')}>
                              {(playlists.data ?? []).map((p) => (
                                <option key={p.identifier} value={p.identifier}>
                                  {p.title}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {playlists.isLoading && (
                          <p className="pub-hint">
                            {t('Looking for your playlists…')}
                          </p>
                        )}
                      </div>
                      {playlistSel === 'new' && (
                        <div className="pub-sub">
                          <div className="pub-field">
                            <label htmlFor={`${ids}-pln`}>{t('Playlist name')}</label>
                            <input
                              id={`${ids}-pln`}
                              className={clsx(
                                'input',
                                playlistError && 'invalid'
                              )}
                              value={plTitle}
                              maxLength={180}
                              autoComplete="off"
                              aria-invalid={Boolean(playlistError)}
                              aria-describedby={
                                playlistError ? `${ids}-pln-err` : undefined
                              }
                              data-pub-invalid={
                                playlistError ? 'true' : undefined
                              }
                              onChange={(e) =>
                                setPlTitle(
                                  e.target.value.replace(/[\r\n]+/g, '')
                                )
                              }
                            />
                            {playlistError && (
                              <p id={`${ids}-pln-err`} className="pub-error">
                                {playlistError}
                              </p>
                            )}
                          </div>
                          <div className="pub-field">
                            <label htmlFor={`${ids}-pld`}>
                              {t('Playlist description')}{' '}
                              <span className="pub-optional">{t('optional')}</span>
                            </label>
                            <MentionBox
                              id={`${ids}-pld`}
                              rows={2}
                              value={plDesc}
                              onText={setPlDesc}
                            />
                          </div>
                          <p className="pub-hint">
                            {t('It uses the first video’s thumbnail and this category.')}
                          </p>
                        </div>
                      )}
                      {onClassic && (
                        <p className="pub-hint">
                          {t('Publishing a video that is already on QDN?')}{' '}
                          <button
                            type="button"
                            className="pub-link"
                            onClick={() => void openClassic()}
                          >
                            {t('Use the classic editor')}
                          </button>
                        </p>
                      )}
                    </div>
                  )}
                </section>
              </fieldset>
              {(!session || !name) && account}
            </>
          )}

          {view === 'publishing' && send && (
            sharing && share ? (
              <ShareProgressView share={share} />
            ) : (
              <ProgressView send={send} covers={covers} />
            )
          )}

          {view === 'done' && send && (
            <>
              <DoneView
                send={send}
                covers={covers}
                onWatch={watch}
                onRetry={retryFailed}
                onRemove={() => void removeOrphans()}
                removing={removing}
              />
              {playlistDone && (
                <p className="pub-hint pub-center">
                  <T
                    text="Added to the playlist <a>{title}</a>."
                    tags={{
                      a: (inside) => (
                        <button
                          type="button"
                          className="pub-link"
                          onClick={() =>
                            void leaveTo(
                              playlistPath(send.plan.name, playlistDone.identifier)
                            )
                          }
                        >
                          {inside}
                        </button>
                      ),
                    }}
                    vars={{ title: playlistDone.title }}
                  />
                </p>
              )}
              {share && done && (
                <ShareDone
                  share={share}
                  published={done.listed.length === done.total && !done.orphans.length && !done.unsure}
                  onRetry={() => void shareToo()}
                />
              )}
            </>
          )}
        </div>

        {view === 'details' && (
          <footer className="pub-foot">
            <div className="pub-foot-info">
              {lowBalance ? (
                <span className="pub-low">
                  <AlertTriangle aria-hidden="true" />{' '}
                  {t('The fee is {fee}, more than your balance ({balance}).', { fee: qort(feeTotal), balance: qort(balance.data) })}
                </span>
              ) : (
                <span>
                  {name ? (
                    <T
                      text="As <b>{name}</b> · Fee {fee}"
                      tags={{ b: (inside) => <strong>{inside}</strong> }}
                      vars={{ name, fee: qort(feeTotal) }}
                    />
                  ) : (
                    t('Fee {fee}', { fee: qort(feeTotal) })
                  )}
                </span>
              )}
            </div>
            <div className="pub-foot-actions">
              {making ? (
                <button type="button" className="btn" onClick={() => songWork.current?.abort()}>
                  {t('Cancel')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn pub-add"
                  // Cancel was here a moment ago: the second of two quick clicks on it does nothing.
                  onClick={(e) => e.detail < 2 && chooseFiles()}
                  disabled={preparing}
                  aria-label={kind === 'video' ? t('Add more videos') : t('Add more files')}
                >
                  <Plus aria-hidden="true" />
                  <span>{t('Add more')}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary pub-go"
                disabled={processing || preparing || !ready.length}
                onClick={() => void publish()}
              >
                {preparing ? (
                  <>
                    <span className="spinner" aria-hidden="true" />{' '}
                    {making
                      ? t('Preparing… {percent}%', { percent: Math.floor(100 * making.all) })
                      : t('Preparing…')}
                  </>
                ) : processing ? (
                  t('Getting ready… {percent}%', { percent: prepPct })
                ) : ready.length > 1 ? (
                  allSongs
                    ? tn(ready.length, 'Publish {n} song', 'Publish {n} songs')
                    : tn(ready.length, 'Publish {n} video', 'Publish {n} videos')
                ) : (
                  t('Publish')
                )}
              </button>
            </div>
          </footer>
        )}

        {view === 'done' && (
          <footer className="pub-foot end">
            <div className="pub-foot-actions">
              <button
                type="button"
                className="btn"
                onClick={() => void uploadAnother()}
              >
                <Plus aria-hidden="true" />
                {singleDone ? t('Publish another') : t('Publish more')}
              </button>
              {singleDone ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => watch(singleDone.metadataId)}
                >
                  {tc('verb', 'Watch')}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void requestClose()}
                >
                  {t('Done')}
                </button>
              )}
            </div>
          </footer>
        )}

        {dragging && (
          <div className="pub-dropping" aria-hidden="true">
            <CloudUpload />
            <span>{t('Drop to add')}</span>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={accept}
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folderInput}
          type="file"
          // Every browser has it under this old name; React takes it as it is written.
          {...{ webkitdirectory: '' }}
          hidden
          onChange={(e) => {
            addFiles(inOrder(e.target.files), true);
            e.target.value = '';
          }}
        />
        <div className="sr-only" role="status" aria-live="polite">
          {announce}
        </div>
      </div>
    </div>,
    document.body
  );
}
