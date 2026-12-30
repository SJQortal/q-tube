// The rows of Music's first page that are yours: the songs you played last, the music videos you
// watched last, songs picked for you, and your artists. All of it is made on this device.
import { History, Play, Star, WandSparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { removeFromContinue, useDismissed } from '../../lib/continueDismissed';
import { isListened } from '../../lib/continueListening.ts';
import { isMusicFiled } from '../../lib/genres';
import { useChecked } from '../../lib/gone';
import { useHiddenKeys } from '../../lib/hidden';
import { dropHidden, isHiddenName } from '../../lib/hiddenNames.ts';
import { t, tc } from '../../lib/i18n.ts';
import {
  musicPath,
  musicVideoPath,
  useLikedSongs,
  useRecentSongs,
  videoKeyOf,
  type MusicData,
  type Song,
} from '../../lib/music';
import {
  pickSongs,
  songTaste,
  yourArtists,
  type SongTaste,
} from '../../lib/music/picks.ts';
import { playSongs } from '../../lib/music/player';
import { isTalk } from '../../lib/music/text.ts';
import { forgetList } from '../../lib/music/videoList';
import { lastSeen } from '../../lib/personal.ts';
import { useHistory, usePersonal } from '../../lib/queries';
import { cameBack, navigate } from '../../lib/router';
import { watchedShare, watchKey } from '../../lib/watched.ts';
import { ShelfRow } from '../ShelfRow';
import { Button, IconButton } from '../ui';
import { VideoCard } from '../VideoCard';
import { ArtistCard, SongCard } from './MusicCards';

const IN_ROW = 16;
const CHECK_FIRST = 8;
const PICKS = 24;
/** With fewer a row says little. */
const FEW_PICKS = 4;
const FEW_ARTISTS = 2;

function SongRow({
  title,
  icon,
  to,
  action,
  songs,
  resume,
}: {
  title: string;
  icon: ReactNode;
  to?: string;
  action?: ReactNode;
  songs: readonly Song[];
  resume?: boolean;
}) {
  return (
    <ShelfRow
      title={title}
      to={to}
      icon={icon}
      action={action}
      count={songs.length}
      first={songs[0].key}
      trackClass="mu-track"
    >
      {songs.map((s, i) => (
        <SongCard key={s.key} songs={songs} index={i} resume={resume} />
      ))}
    </ShelfRow>
  );
}

/** The songs you played last; a long one goes on where it was left. */
function PlayedRow({ songs: all }: { songs: readonly Song[] }) {
  const songs = useMemo(() => all.slice(0, IN_ROW), [all]);
  if (!songs.length) return null;
  return (
    <SongRow
      title={tc('songs', 'Recently played')}
      to={musicPath('recent')}
      icon={<History />}
      songs={songs}
      resume
    />
  );
}

/** The music videos you watched last, with how far you got. */
function WatchedRow() {
  const { data: history } = useHistory();
  const dismissed = useDismissed();
  const hide = useHiddenKeys();
  const videos = useMemo(
    () =>
      dropHidden(
        lastSeen(
          history,
          dismissed,
          (h) => isMusicFiled(h) && !isListened(h) && !isTalk(h.title)
        ),
        hide,
        (h) => h.name
      )
        .slice(0, IN_ROW)
        .map((h) => ({ ...h, created: null })),
    [history, dismissed, hide]
  );
  const checked = useChecked(history ? videos : undefined, CHECK_FIRST);
  if (!videos.length) return null;
  return (
    <ShelfRow
      title={t('Recently watched')}
      icon={<History />}
      count={checked ? videos.length : 0}
      first={videoKeyOf(videos[0])}
      action={
        <Button size="sm" variant="ghost" onClick={() => navigate('/history')}>
          {tc('watched videos', 'History')}
        </Button>
      }
    >
      {checked
        ? videos.map((v, i) => (
            <div key={videoKeyOf(v)} className="shelf-item removable">
              <VideoCard
                v={v}
                delay={i}
                progress={watchedShare(v.position, v.duration) ?? 0}
                check
                to={musicVideoPath(v.name, v.metadataId)}
                // What goes on after it are videos like it, not the list it was opened from before.
                onClick={() => forgetList(videoKeyOf(v))}
              />
              <IconButton
                label={t('Remove from this list')}
                size="sm"
                className="remove-btn"
                onClick={() =>
                  removeFromContinue(
                    [watchKey(v.name, v.metadataId)],
                    v.title,
                    'recent'
                  )
                }
              >
                <X />
              </IconButton>
            </div>
          ))
        : videos
            .slice(0, 5)
            .map((v) => (
              <div key={videoKeyOf(v)} className="shelf-item skeleton-card" />
            ))}
    </ShelfRow>
  );
}

/** The picks of the last visit to the page: Back finds the same ones. */
let picked: readonly Song[] = [];

/** Songs like the ones you play. They stay as they are while the page is open, also when one of them is played. */
function PickedRow({
  music: { lib },
  taste,
  known,
}: {
  music: MusicData;
  taste: SongTaste;
  known: readonly Song[];
}) {
  const hidden = useHiddenKeys();
  const [opened] = useState(() => Date.now());
  const [picks, setPicks] = useState<readonly Song[]>(() =>
    cameBack() ? picked : []
  );
  if (!picks.length && lib.songs.length) {
    const now = pickSongs(lib.songs, taste, known, opened, PICKS);
    if (now.length) setPicks(now);
  }
  useEffect(() => {
    picked = picks;
  }, [picks]);
  const songs = useMemo(
    () =>
      picks
        .filter((s) => !isHiddenName(hidden, s.name))
        .map((s) => lib.byKey.get(s.key) ?? s),
    [picks, hidden, lib]
  );
  if (songs.length < FEW_PICKS) return null;
  return (
    <SongRow
      title={tc('songs', 'Picked for you')}
      icon={<WandSparkles />}
      songs={songs}
      action={
        <Button
          size="sm"
          variant="ghost"
          icon={<Play />}
          onClick={() => playSongs(songs, { start: 0, shuffle: false })}
        >
          {t('Play all')}
        </Button>
      }
    />
  );
}

/** What you played and liked, and what that says of your taste (nothing with it off in Settings). */
function useYourTaste(music: MusicData) {
  const personal = usePersonal();
  const played = useRecentSongs(music);
  const liked = useLikedSongs(music);
  const ready = played.ready && liked.ready;
  const known = useMemo(
    () => [...played.songs, ...liked.songs],
    [played.songs, liked.songs]
  );
  const taste = useMemo(
    () =>
      personal && ready && known.length
        ? songTaste(played.songs, liked.songs)
        : null,
    [personal, ready, known, played.songs, liked.songs]
  );
  return { played: played.songs, known, taste };
}

/** At the top of Music. */
export function YourMusic({ music }: { music: MusicData }) {
  const { played, known, taste } = useYourTaste(music);
  return (
    <>
      <PlayedRow songs={played} />
      <WatchedRow />
      {taste && <PickedRow music={music} taste={taste} known={known} />}
    </>
  );
}

/** The artists you play and like most. */
export function YourArtistsRow({ music }: { music: MusicData }) {
  const { taste } = useYourTaste(music);
  const { artists: all } = music.lib;
  const artists = useMemo(
    () => (taste ? yourArtists(all, taste).slice(0, IN_ROW) : []),
    [all, taste]
  );
  if (artists.length < FEW_ARTISTS) return null;
  return (
    <ShelfRow
      title={t('Your artists')}
      icon={<Star />}
      count={artists.length}
      first={artists[0].key}
      trackClass="mu-track artists"
    >
      {artists.map((a) => (
        <ArtistCard key={a.key} artist={a} />
      ))}
    </ShelfRow>
  );
}
