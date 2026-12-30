// The rows of the first page of Podcasts that are yours: the episodes you did not finish, more of the
// shows you listen to, and what you heard to its end. All of it is made on this device.
import { History, Podcast, X } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { removeFromContinue, useDismissed } from '../../lib/continueDismissed';
import { isListened } from '../../lib/continueListening.ts';
import { useHiddenKeys } from '../../lib/hidden';
import { dropHidden } from '../../lib/hiddenNames.ts';
import { continueItems } from '../../lib/homeSections';
import { phrase, t, tc } from '../../lib/i18n.ts';
import { forgetList } from '../../lib/music/videoList';
import { videoKeyOf } from '../../lib/music/videoQueue';
import { isFinished, isKnown, lastSeen } from '../../lib/personal.ts';
import { unheardOf } from '../../lib/podcasts/library';
import { podcastVideoPath } from '../../lib/podcasts/paths';
import {
  IN_ROW,
  useHeld,
  type PodcastEpisode,
  type PodcastLibrary,
} from '../../lib/podcasts/queries';
import { useHistory, usePersonal } from '../../lib/queries';
import { navigate } from '../../lib/router';
import type { HistoryEntry } from '../../lib/types';
import { watchKey } from '../../lib/watched.ts';
import { ShelfRow } from '../ShelfRow';
import { Button, IconButton } from '../ui';
import { VideoCard } from '../VideoCard';
import { EpisodeCard, EpisodeShelf } from './Episodes';

/** What goes on after it is its own show: not the other ones that were left, nor the list it was opened from before. */
const openAlone = (e: PodcastEpisode): void => forgetList(videoKeyOf(e.row.v));

type Heard = HistoryEntry & { progress?: number };

/**
 * Episodes of your history. One that the list of podcasts does not have (an older one, on another
 * node than your own) shows by what the history knows of it.
 */
function HistoryRow({
  title,
  episodes,
  lib,
  loading,
  continued,
  removeLabel,
}: {
  title: ReactNode;
  episodes: readonly Heard[];
  lib: PodcastLibrary;
  loading: boolean;
  continued?: boolean;
  removeLabel: string;
}) {
  if (!episodes.length) return null;
  return (
    <ShelfRow
      title={title}
      icon={<History />}
      count={loading ? 0 : episodes.length}
      first={videoKeyOf(episodes[0])}
      continued={continued}
      action={
        <Button size="sm" variant="ghost" onClick={() => navigate('/history')}>
          {tc('watched videos', 'History')}
        </Button>
      }
    >
      {episodes.map((h, i) => {
        const key = videoKeyOf(h);
        const e = lib.episodeOf.get(key);
        if (loading)
          return <div key={key} className="shelf-item skeleton-card" />;
        return (
          <div key={key} className="shelf-item removable">
            {e ? (
              <EpisodeCard
                e={e}
                show={lib.showOf.get(e.show) ?? null}
                delay={i}
                progress={h.progress}
                onOpen={openAlone}
              />
            ) : (
              <VideoCard
                v={{ ...h, created: null }}
                delay={i}
                progress={h.progress}
                check
                to={podcastVideoPath(h.name, h.metadataId)}
                onClick={() => forgetList(key)}
              />
            )}
            <IconButton
              label={removeLabel}
              size="sm"
              className="remove-btn"
              onClick={() =>
                removeFromContinue(
                  [watchKey(h.name, h.metadataId)],
                  h.title,
                  continued ? 'episode' : 'recent'
                )
              }
            >
              <X />
            </IconButton>
          </div>
        );
      })}
    </ShelfRow>
  );
}

const byName = (h: HistoryEntry): string => h.name;
/** In the list of podcasts, or opened or published as one. */
const isEpisode = (lib: PodcastLibrary, h: HistoryEntry): boolean =>
  lib.episodeOf.has(videoKeyOf(h)) || isListened(h);

interface Row {
  lib: PodcastLibrary;
  loading: boolean;
}

/** Episodes that were begun and are not finished. */
export function ContinueRow({ lib, loading }: Row) {
  const { data: history } = useHistory();
  const dismissed = useDismissed();
  const hide = useHiddenKeys();
  const begun = useMemo(
    () =>
      dropHidden(continueItems(history, dismissed), hide, byName)
        .filter((h) => isEpisode(lib, h))
        .slice(0, IN_ROW),
    [history, dismissed, hide, lib]
  );
  return (
    <HistoryRow
      title={t('Continue listening')}
      episodes={begun}
      lib={lib}
      loading={loading}
      continued
      removeLabel={t('Remove from Continue listening')}
    />
  );
}

/** Episodes that were heard to their end, the last one first. */
export function HeardRow({ lib, loading }: Row) {
  const { data: history } = useHistory();
  const dismissed = useDismissed();
  const hide = useHiddenKeys();
  const heard = useMemo(
    () =>
      dropHidden(
        lastSeen(history, dismissed, (h) => isFinished(h) && isEpisode(lib, h)),
        hide,
        byName
      )
        .slice(0, IN_ROW)
        .map((h) => ({ ...h, progress: 1 })),
    [history, dismissed, hide, lib]
  );
  return (
    <HistoryRow
      title={tc('podcasts', 'Recently listened')}
      episodes={heard}
      lib={lib}
      loading={loading}
      removeLabel={t('Remove from this list')}
    />
  );
}

const keyOfEpisode = (e: PodcastEpisode): string => videoKeyOf(e.row.v);

/** The newest episodes you did not hear, of the shows you listen to. */
export function YourShowsRow({
  lib,
  fresh,
}: {
  lib: PodcastLibrary;
  fresh: number;
}) {
  const personal = usePersonal();
  const { data: history } = useHistory();
  const more = useMemo(() => {
    if (!personal || !history?.length) return [];
    const known = history.filter(isKnown).flatMap((h) => {
      const e = lib.episodeOf.get(videoKeyOf(h));
      return e ? [e.show] : [];
    });
    const seen = new Set(history.map(videoKeyOf));
    return unheardOf(lib.episodes, new Set(known), seen, IN_ROW);
  }, [personal, history, lib]);
  const row = useHeld(more, keyOfEpisode, IN_ROW, fresh);
  return (
    <EpisodeShelf
      title={phrase('More from your shows')}
      icon={<Podcast />}
      episodes={row}
      lib={lib}
    />
  );
}
