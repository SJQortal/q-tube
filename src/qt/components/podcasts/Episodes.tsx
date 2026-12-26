// An episode in the lists of Podcasts: a card in the rows of the first page, and a wide row with
// what it is about in the longer lists.
import clsx from 'clsx';
import { CheckCheck, MicVocal } from 'lucide-react';
import { memo, useCallback, useState, type ReactNode } from 'react';
import { duration } from '../../lib/format';
import { listVideos } from '../../lib/music/videoList';
import { videoKeyOf } from '../../lib/music/videoQueue';
import { withTitle } from '../../lib/podcasts/episodes';
import { aboutLine } from '../../lib/podcasts/library';
import { podcastVideoPath, showPath } from '../../lib/podcasts/paths';
import type {
  PodcastEpisode,
  PodcastLibrary,
  PodcastShow,
} from '../../lib/podcasts/queries';
import { useCard, useWatched } from '../../lib/queries';
import { Link } from '../../lib/router';
import { markTransition } from '../../lib/transitions';
import { Sentinel } from '../../pages/Feed';
import { Ago } from '../Ago';
import { ShelfRow } from '../ShelfRow';
import { Thumb, useVisible, VideoCard } from '../VideoCard';
import { ShowArt } from './ShowArt';

/** The show and the number over an episode's title. `show`: false on the show's own page. */
export function Kicker({
  e,
  show,
}: {
  e: PodcastEpisode;
  show: PodcastShow | null;
}) {
  if (!show && !e.number) return null;
  return (
    <span className="pod-kicker">
      {show && (
        <span className="truncate">
          {show.named ? show.title : show.channel}
        </span>
      )}
      {e.number && <span className="pod-number">Ep. {e.number}</span>}
    </span>
  );
}

/** An episode's card in a sideways row; it opens in the display for podcasts. */
export const EpisodeCard = memo(function EpisodeCard({
  e,
  show,
  delay,
  progress,
  onOpen,
}: {
  e: PodcastEpisode;
  show: PodcastShow | null;
  delay?: number;
  progress?: number;
  onOpen: () => void;
}) {
  const { v } = e.row;
  const text = useCallback(
    (whole: string) => (
      <>
        <Kicker e={e} show={show} />
        <div className="vtitle clamp-2" title={whole}>
          {withTitle(e, whole).title}
        </div>
      </>
    ),
    [e, show]
  );
  return (
    <VideoCard
      v={v}
      delay={delay}
      progress={progress}
      showChannel={false}
      to={podcastVideoPath(v.name, v.metadataId)}
      onClick={onOpen}
      text={text}
    />
  );
});

/** How long it is, or what is left of it. */
function Length({
  e,
  seconds,
}: {
  e: PodcastEpisode;
  seconds?: number | null;
}) {
  const watched = useWatched(e.row.v.name, e.row.v.metadataId);
  if (watched !== null && watched >= 1)
    return (
      <span className="pod-done">
        <CheckCheck aria-hidden="true" /> Finished
      </span>
    );
  if (!seconds) return null;
  const left = watched ? Math.ceil((seconds * (1 - watched)) / 60) : 0;
  return left ? (
    <span className="pod-left">{left} min left</span>
  ) : (
    <span>{duration(seconds)}</span>
  );
}

/** A wide row: the picture, what it is about, with whom, and how much of it is left. */
export const EpisodeRow = memo(function EpisodeRow({
  e: listed,
  show,
  own = false,
  onOpen,
}: {
  e: PodcastEpisode;
  show: PodcastShow | null;
  /** On the show's own page. */
  own?: boolean;
  onOpen: () => void;
}) {
  const [ref, visible] = useVisible<HTMLDivElement>();
  const { v, about } = listed.row;
  const { data: card } = useCard(v.name, v.metadataId, visible);
  const e = withTitle(listed, card?.title);
  const text = aboutLine(about);
  // (Its name is mostly the first word of the title.)
  const guest = e.guest && !e.title.startsWith(e.guest) ? e.guest : null;
  return (
    <div ref={ref} className="pod-ep">
      <Link
        to={podcastVideoPath(v.name, v.metadataId)}
        className="pod-ep-main"
        title={card?.title || v.title}
        onClick={(ev) => {
          onOpen();
          markTransition(ev.currentTarget.querySelector('.vthumb'));
        }}
      >
        <Thumb
          name={v.name}
          metadataId={v.metadataId}
          visible={visible}
          extracts={card?.extracts ?? 0}
          clip={card?.clip}
          saveable={v}
        />
        <span className="pod-ep-text">
          <Kicker e={e} show={own ? null : show} />
          <b className="pod-ep-title clamp-2">{e.title}</b>
          {text && <span className="pod-ep-about clamp-2">{text}</span>}
          <span className="pod-facts">
            {guest && (
              <span className="pod-guest">
                <MicVocal aria-hidden="true" />
                <span className="truncate">{guest}</span>
              </span>
            )}
            <Ago at={v.created} />
            <Length e={e} seconds={card?.duration} />
          </span>
        </span>
      </Link>
      {!own && show && (
        <Link
          to={showPath(show)}
          className="pod-ep-show"
          aria-label={`Open ${show.title}`}
          data-tip={show.title}
        >
          <ShowArt show={show} size={52} visible={visible} />
        </Link>
      )}
    </div>
  );
});

const STEP = 30;
/** Episodes under each other, more of them as the end comes near. The one that is opened goes on with the others. */
export function EpisodeList({
  episodes,
  lib,
  title,
  to,
  own = false,
}: {
  episodes: readonly PodcastEpisode[];
  lib: Pick<PodcastLibrary, 'showOf'>;
  /** What the queue calls this list, and its page. */
  title: string;
  to: string;
  own?: boolean;
}) {
  const [shown, setShown] = useState(STEP);
  const onOpen = useCallback(
    () =>
      listVideos(
        title,
        to,
        episodes.map((e) => e.row)
      ),
    [title, to, episodes]
  );
  return (
    <>
      <div className={clsx('pod-list', own && 'own')}>
        {episodes.slice(0, shown).map((e) => (
          <EpisodeRow
            key={videoKeyOf(e.row.v)}
            e={e}
            show={lib.showOf.get(e.show) ?? null}
            own={own}
            onOpen={onOpen}
          />
        ))}
      </div>
      <Sentinel
        active={shown < episodes.length}
        onVisible={() => setShown((n) => n + STEP)}
      />
    </>
  );
}

/** Episodes in a sideways row. The one that is opened goes on with the others of `queue`. */
export function EpisodeShelf({
  title,
  icon,
  to,
  episodes,
  queue = episodes,
  lib,
  loading,
}: {
  title: string;
  icon: ReactNode;
  to: string;
  episodes: readonly PodcastEpisode[];
  queue?: readonly PodcastEpisode[];
  lib: Pick<PodcastLibrary, 'showOf'>;
  loading?: boolean;
}) {
  if (!episodes.length && !loading) return null;
  return (
    <ShelfRow
      title={title}
      to={to}
      icon={icon}
      count={episodes.length}
      first={episodes[0] && videoKeyOf(episodes[0].row.v)}
    >
      {loading
        ? Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="shelf-item skeleton-card" />
          ))
        : episodes.map((e, i) => (
            <div key={videoKeyOf(e.row.v)} className="shelf-item">
              <EpisodeCard
                e={e}
                show={lib.showOf.get(e.show) ?? null}
                delay={i}
                onOpen={() =>
                  listVideos(
                    title,
                    to,
                    queue.map((x) => x.row)
                  )
                }
              />
            </div>
          ))}
    </ShelfRow>
  );
}
