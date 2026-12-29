// An episode in the lists of Podcasts: a card in the rows of the first page, and a wide row with
// what it is about in the longer lists.
import clsx from 'clsx';
import { CheckCheck, MicVocal } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { duration, num } from '../../lib/format';
import { t, tc, tp, type Phrase } from '../../lib/i18n.ts';
import { videoKeyOf } from '../../lib/music/videoQueue';
import { wholeTitle, withTitle } from '../../lib/podcasts/episodes';
import { aboutIn } from '../../lib/podcasts/library';
import { podcastVideoPath, showPath } from '../../lib/podcasts/paths';
import {
  useHeld,
  type PodcastEpisode,
  type PodcastLibrary,
  type PodcastShow,
} from '../../lib/podcasts/queries';
import { useCard, useWatched } from '../../lib/queries';
import { Link } from '../../lib/router';
import { markTransition } from '../../lib/transitions';
import { Sentinel } from '../../pages/Feed';
import { Ago } from '../Ago';
import { ShelfRow } from '../ShelfRow';
import { Thumb, useVisible, VideoCard } from '../VideoCard';
import { listEpisodes } from './listEpisodes';
import { ShowArt } from './ShowArt';
import { OtherTitle, SourceName } from './SourceName';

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
      {e.number && (
        <span className="pod-number">
          {tc('podcasts', 'Ep. {n}', { n: e.number })}
        </span>
      )}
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
  onOpen: (e: PodcastEpisode) => void;
}) {
  const { v } = e.row;
  const open = useCallback(() => onOpen(e), [onOpen, e]);
  const text = useCallback(
    (whole: string) => {
      const now = withTitle(e, whole);
      return (
        <>
          <Kicker e={now} show={show} />
          <div className="vtitle clamp-2" title={wholeTitle(e.row.v, whole)}>
            {now.title}
          </div>
        </>
      );
    },
    [e, show]
  );
  return (
    <VideoCard
      v={v}
      delay={delay}
      progress={progress}
      showChannel={false}
      to={podcastVideoPath(v.name, v.metadataId)}
      onClick={open}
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
        <CheckCheck aria-hidden="true" /> {tc('watched episode', 'Finished')}
      </span>
    );
  if (!seconds) return null;
  const left = watched ? Math.ceil((seconds * (1 - watched)) / 60) : 0;
  return left ? (
    <span className="pod-left">
      {t('{minutes} min left', { minutes: num(left) })}
    </span>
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
  onOpen: (e: PodcastEpisode) => void;
}) {
  const [ref, visible] = useVisible<HTMLDivElement>();
  const { v } = listed.row;
  const { data: card } = useCard(v.name, v.metadataId, visible);
  const e = withTitle(listed, card?.title);
  const text = aboutIn(listed.row);
  // (Its name is mostly the first word of the title.)
  const guest = e.guest && !e.title.startsWith(e.guest) ? e.guest : null;
  return (
    <div ref={ref} className="pod-ep">
      <Link
        to={podcastVideoPath(v.name, v.metadataId)}
        className="pod-ep-main"
        title={wholeTitle(v, card?.title)}
        onClick={(ev) => {
          onOpen(listed);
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
          <OtherTitle v={v} />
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
            <SourceName v={v} plain />
          </span>
        </span>
      </Link>
      {!own && show && (
        <Link
          to={showPath(show)}
          className="pod-ep-show"
          aria-label={tc('a podcast', 'Open {name}', { name: show.title })}
          data-tip={show.title}
        >
          <ShowArt show={show} size={52} visible={visible} />
        </Link>
      )}
    </div>
  );
});

/** What opens an episode of a list. It stays the same when the list grows, so that its cards are not drawn again. */
function useOpens(
  title: Phrase,
  to: string | null,
  list: readonly PodcastEpisode[]
): (e: PodcastEpisode) => void {
  const now = useRef({ title, to, list });
  useEffect(() => {
    now.current = { title, to, list };
  }, [title, to, list]);
  return useCallback((e) => {
    const { title, to, list } = now.current;
    listEpisodes(title, to, list, e);
  }, []);
}

const keyOfEpisode = (e: PodcastEpisode): string => videoKeyOf(e.row.v);
const STEP = 30;
/** Episodes under each other, more of them as the end comes near. The one that is opened goes on with the others. */
export function EpisodeList({
  episodes: all,
  lib,
  title,
  to,
  own = false,
  fresh = null,
  end,
}: {
  episodes: readonly PodcastEpisode[];
  lib: Pick<PodcastLibrary, 'showOf'>;
  /** What the queue calls this list, and its page. */
  title: Phrase;
  to: string;
  own?: boolean;
  /** Older ones may come while it is shown (usePodcasts' `fresh`): then those that are on the page stay where they are. */
  fresh?: number | null;
  /** After the last one. */
  end?: ReactNode;
}) {
  const [shown, setShown] = useState(STEP);
  const episodes = useHeld(all, keyOfEpisode, shown, fresh);
  const onOpen = useOpens(title, to, episodes);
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
      {shown >= episodes.length && end}
    </>
  );
}

/** Episodes in a sideways row. The one that is opened goes on with the others of `queue`. `to`: the row's own page. */
export function EpisodeShelf({
  title,
  icon,
  to = null,
  episodes,
  queue = episodes,
  lib,
  loading,
}: {
  title: Phrase;
  icon: ReactNode;
  to?: string | null;
  episodes: readonly PodcastEpisode[];
  queue?: readonly PodcastEpisode[];
  lib: Pick<PodcastLibrary, 'showOf'>;
  loading?: boolean;
}) {
  const onOpen = useOpens(title, to, queue);
  if (!episodes.length && !loading) return null;
  return (
    <ShelfRow
      title={tp(title)}
      to={to ?? undefined}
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
                onOpen={onOpen}
              />
            </div>
          ))}
    </ShelfRow>
  );
}
