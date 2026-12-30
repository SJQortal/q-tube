// An episode opened from Podcasts: the Watch page with the look of Podcasts around it. Its show, its
// guest and its topics lead further into Podcasts, and the list it was opened from goes on after it;
// without one, the other episodes of its show do.
import clsx from 'clsx';
import {
  AudioLines,
  ListMusic,
  ListVideo,
  MicVocal,
  Podcast,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { duration, type Chapter } from '../../lib/format';
import { phrase, t, tc, tn, tp } from '../../lib/i18n.ts';
import { movedInList, useVideoList } from '../../lib/music/videoList';
import { afterThis, videoKeyOf } from '../../lib/music/videoQueue';
import { scrollMotion } from '../../lib/motion';
import { titleIn, wholeTitle, withTitle } from '../../lib/podcasts/episodes';
import {
  episodesWith,
  goesOn,
  topicName,
  topicPhrase,
  topicsOf,
  variedOf,
} from '../../lib/podcasts/library';
import {
  podcastsPath,
  podcastVideoPath,
  showPath,
} from '../../lib/podcasts/paths';
import { guestsOf, plainName } from '../../lib/podcasts/title';
import {
  episodesAbout,
  IN_ROW,
  useEpisode,
  usePodcasts,
  useShow,
  useSubwireNotes,
  type PodcastEpisode,
  type PodcastLibrary,
  type PodcastShow,
} from '../../lib/podcasts/queries';
import { useCard } from '../../lib/queries';
import { channelPath, Link } from '../../lib/router';
import {
  isSubwireEpisode,
  listedBy,
  notesBeside,
  SUBWIRE,
} from '../../lib/sources/subwire';
import { useSettings } from '../../lib/store';
import { markTransition } from '../../lib/transitions';
import type { VideoCard } from '../../lib/types';
import { WatchPage } from '../../pages/Watch';
import { Ago } from '../Ago';
import { CategoryIcon } from '../CategoryIcon';
import { ShelfLink } from '../ShelfLink';
import { Avatar, Banner, Button, Skeleton, Switch } from '../ui';
import { Thumb, useVisible } from '../VideoCard';
import type { HeadProps, PartProps, WatchDisplay } from '../watchDisplay';
import { isLeaving, useListOf } from '../music/useListOf';
import { EpisodeShelf } from './Episodes';
import { listEpisodes } from './listEpisodes';
import { ShowArt } from './ShowArt';
import { ShowNotes } from './ShowNotes';
import { OtherTitle, SourceName } from './SourceName';
import { Waves } from './Waves';

/** What the Watch page shows and plays for an episode. */
interface PodcastNav extends WatchDisplay {
  /** The open one; null when it is not known as a podcast (any more, or not yet). */
  here: PodcastEpisode | null;
  /** With all of its episodes. */
  show: PodcastShow | null;
  /** What SubWire says of it beside its video, and its whole title there. */
  notes: string | null;
  there: string | null;
  /** What is left of the list it was opened from, all the way round. */
  after: readonly PodcastEpisode[];
  /** What goes on after a short list. */
  more: readonly PodcastEpisode[];
  lib: PodcastLibrary;
  /** What plays next is not known yet. */
  loading: boolean;
  /** The node did not give the list. */
  retry: (() => unknown) | null;
}

/** An episode as what plays next is called. */
const asNext = (e: PodcastEpisode | null | undefined): VideoCard | null => {
  const v = e?.row.v;
  return v ? (titleIn(v) === v.title ? v : { ...v, title: titleIn(v) }) : null;
};

export function PodcastVideoPage({
  name,
  identifier,
}: {
  name: string;
  identifier: string;
}) {
  const metadataId = listedBy(identifier);
  const hereKey = videoKeyOf({ name, metadataId });
  const { lib, error, refetch } = usePodcasts();
  const { episode: here, show: some, loading } = useEpisode(name, metadataId);
  const { show: all, complete } = useShow(
    name,
    some?.part ?? '',
    some !== null
  );
  const show = all ?? some;
  const { data: beside } = useSubwireNotes(here?.row.v);
  const { keys, listed } = useListOf(hereKey);
  /** It is a video now, which has its place in the list: this page only leads there. */
  const isOver = useRef(false);
  const onMoved = useCallback((from: string, to: string) => {
    isOver.current = true;
    movedInList(from, to);
  }, []);
  const nav = useMemo<PodcastNav>(() => {
    const ofShow = show?.episodes ?? [];
    const own = new Map(ofShow.map((e) => [videoKeyOf(e.row.v), e]));
    const list = listed
      ? keys.flatMap((k) =>
          k === hereKey ? [null] : (own.get(k) ?? lib.episodeOf.get(k) ?? [])
        )
      : ofShow.map((e) => (videoKeyOf(e.row.v) === hereKey ? null : e));
    const at = list.indexOf(null);
    const after = afterThis(list, at).filter((e) => e !== null);
    const more = loading
      ? []
      : goesOn(
          hereKey,
          after,
          show,
          lib.episodes,
          (here && topicsOf(here.row.v)[0]) ?? null
        );
    return {
      look: 'podcast-video',
      podcast: true,
      pathOf: podcastVideoPath,
      onMoved,
      here,
      show,
      after,
      more,
      lib,
      loading,
      retry: error ? refetch : null,
      next: asNext(after[0] ?? more[0]),
      previous: at > 0 ? asNext(list[at - 1]) : null,
      cover: beside?.cover,
      notes: beside?.notes ?? null,
      there: beside?.title ?? null,
      ui: UI,
    };
  }, [
    listed,
    keys,
    hereKey,
    here,
    show,
    lib,
    loading,
    error,
    refetch,
    beside,
    onMoved,
  ]);
  // Opened from a link or another page: its show is what goes on, also when a later one is open.
  useEffect(() => {
    if (!all || !complete || !here || isOver.current) return;
    if (useVideoList.getState().keys.includes(hereKey)) return;
    if (!isLeaving())
      listEpisodes(all.title, showPath(all), all.episodes, here);
  }, [listed, all, complete, here, hereKey]);
  return <WatchPage name={name} identifier={identifier} display={nav} />;
}

// ---------------------------------------------------------------- the parts of the page

/** The light of a lamp in a studio, and a voice. */
function Backdrop() {
  return (
    <div className="pod-light" aria-hidden="true">
      <Waves className="pod-waves" />
    </div>
  );
}

function Head({
  nav,
  video,
  actions,
  subscribe,
  chapters,
  seek,
}: HeadProps<PodcastNav>) {
  const { here, show, lib } = nav;
  const next = nav.after[0] ?? nav.more[0];
  const e = here && withTitle(here, video.title, nav.there);
  const topics = topicsOf(here?.row.v ?? video);
  return (
    <header className="pod-head">
      <div className="pod-head-top">
        {show && (
          <Link to={showPath(show)} className="pod-head-art" tabIndex={-1}>
            <ShowArt show={show} size={84} />
          </Link>
        )}
        <div className="pod-head-text">
          <div className="pod-head-line">
            {show && (
              <Link className="pod-head-show" to={showPath(show)}>
                <Podcast aria-hidden="true" />
                <span className="truncate">{show.title}</span>
              </Link>
            )}
            {e?.number && (
              <span className="pod-number">
                {tc('podcasts', 'Episode {n}', { n: e.number })}
              </span>
            )}
            {video.created ? (
              <span>
                <Ago at={video.created} />
              </span>
            ) : null}
            <SourceName
              v={
                here?.row.v ??
                (isSubwireEpisode(video.metadataId)
                  ? { ...video, source: SUBWIRE, sourceId: video.metadataId }
                  : null)
              }
            />
          </div>
          <h1
            className="pod-title"
            title={
              here
                ? wholeTitle(here.row.v, video.title, nav.there)
                : video.title
            }
          >
            {e?.title ?? video.title}
          </h1>
          {here && <OtherTitle v={here.row.v} />}
          {(e?.guest || topics.length > 0) && (
            <div className="mv-kinds">
              {guestsOf(e?.guest ?? '').map((guest) => (
                <Link
                  key={guest}
                  className="chip pod-guest-chip"
                  // (The other titles may have the name without the rank.)
                  to={podcastsPath(null, plainName(guest))}
                  data-tip={tc('a guest', 'More with {name}', { name: guest })}
                >
                  <MicVocal aria-hidden="true" /> {guest}
                </Link>
              ))}
              {topics.map((topic) => (
                <Link key={topic} className="chip" to={podcastsPath(topic)}>
                  <CategoryIcon id={topic} /> {topicName(topic)}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mv-bar">
        <Link to={channelPath(video.name)} className="mv-channel">
          <Avatar name={video.name} size={36} ring="play" />
          <span className="mv-channel-text">
            <b className="truncate">{video.name}</b>
            <span>{tc('under a name', 'Publisher')}</span>
          </span>
        </Link>
        {subscribe}
        {actions}
      </div>
      {/* Where the queue is far below the video. */}
      {next && (
        <section className="mv-next" aria-label={tc('in the queue', 'Next')}>
          <span className="mv-queue-label">{tc('in the queue', 'Next')}</span>
          <QueueRow
            e={next}
            show={next.show === here?.show ? null : lib.showOf.get(next.show)}
          />
          <Button
            variant="ghost"
            size="sm"
            icon={<ListVideo />}
            onClick={() =>
              document
                .querySelector('.mv-queue')
                ?.scrollIntoView({ behavior: scrollMotion() })
            }
          >
            {t('Queue')}
          </Button>
        </section>
      )}
      {chapters.length > 0 && <Chapters chapters={chapters} seek={seek} />}
    </header>
  );
}

/** So many chapters at first. */
const CHAPTERS = 8;
/** What the episode is about, part by part; a press goes there. */
function Chapters({
  chapters,
  seek,
}: {
  chapters: readonly Chapter[];
  seek: (seconds: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const long = chapters.length > CHAPTERS + 1;
  const shown = long && !open ? chapters.slice(0, CHAPTERS) : chapters;
  return (
    <section className="pod-chapters" aria-label={t('Chapters')}>
      <h2>
        <ListMusic aria-hidden="true" /> {tc('podcasts', 'In this episode')}
      </h2>
      <ol>
        {shown.map((c) => (
          <li key={c.start}>
            <button type="button" onClick={() => seek(c.start)}>
              <span className="pod-time">{duration(c.start) || '0:00'}</span>
              <span>{c.title}</span>
            </button>
          </li>
        ))}
      </ol>
      {long && (
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open
            ? t('Show less')
            : tn(chapters.length, 'All {n} chapters', 'All {n} chapters')}
        </Button>
      )}
    </section>
  );
}

/** An episode of the queue. `show`: its show, where the queue has several. */
const QueueRow = memo(function QueueRow({
  e: listed,
  show,
  playing,
}: {
  e: PodcastEpisode;
  show?: PodcastShow | null;
  playing?: boolean;
}) {
  const [ref, visible] = useVisible<HTMLAnchorElement>('300px');
  const { v } = listed.row;
  const { data: card } = useCard(v.name, v.metadataId, visible);
  const e = withTitle(listed, card?.title);
  return (
    <Link
      ref={ref}
      to={podcastVideoPath(v.name, v.metadataId)}
      className={clsx('mv-row', playing && 'playing')}
      aria-current={playing ? 'true' : undefined}
      onClick={(ev) =>
        markTransition(ev.currentTarget.querySelector('.vthumb'))
      }
    >
      <span className="mv-row-picture">
        <Thumb
          name={v.name}
          metadataId={v.metadataId}
          visible={visible}
          extracts={card?.extracts ?? 0}
          hoverable={!playing}
        />
        {playing && (
          <span className="mv-row-on">
            <AudioLines />
          </span>
        )}
      </span>
      <span className="mv-row-text">
        <b className="clamp-2">{e.title}</b>
        <span className="truncate">
          {e.number && `${tc('podcasts', 'Ep. {n}', { n: e.number })} · `}
          {show ? `${show.title} · ` : ''}
          <Ago at={v.created} />
        </span>
      </span>
      {card?.duration ? (
        <span className="mv-row-time">{duration(card.duration)}</span>
      ) : null}
    </Link>
  );
});

/** The queue shows this many at first, and this many more each time. */
const STEP = 25;

function Queue({ nav }: { nav: PodcastNav }) {
  const { title: called, to } = useVideoList();
  const title = tp(called);
  const autoplay = useSettings((s) => s.autoplayNext);
  const update = useSettings((s) => s.update);
  const [shown, setShown] = useState(STEP);
  const { after, more, here, lib } = nav;
  const none = !after.length && !more.length;
  // Their show stands with those that are of another one.
  const row = (e: PodcastEpisode) => (
    <QueueRow
      key={videoKeyOf(e.row.v)}
      e={e}
      show={e.show === here?.show ? null : lib.showOf.get(e.show)}
    />
  );
  return (
    <section className="mv-queue" aria-label={t('Queue')}>
      {here && (
        <>
          <h3 className="mv-queue-label">{t('Now playing')}</h3>
          <QueueRow e={here} playing />
        </>
      )}
      <div className="mv-queue-head">
        <div className="mv-queue-title">
          <h3 className="mv-queue-label">{tc('in the queue', 'Next')}</h3>
          {after.length > 0 &&
            title &&
            (to ? (
              <ShelfLink to={to}>{title}</ShelfLink>
            ) : (
              <span className="truncate">{title}</span>
            ))}
        </div>
        <span
          className="mv-autoplay"
          data-tip={tc('podcasts', 'Play the next episode when this one ends')}
        >
          {t('Autoplay')}
          <Switch
            checked={autoplay}
            onChange={(v) => update({ autoplayNext: v })}
            label={tc('podcasts', 'Autoplay the next episode')}
          />
        </span>
      </div>
      {none && nav.retry ? (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={() => void nav.retry?.()}>
              {t('Try again')}
            </Button>
          }
        >
          {tc('podcasts', 'The episodes did not load.')}
        </Banner>
      ) : none && nav.loading ? (
        <div role="status" aria-label={t('Loading the queue')}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="mv-row">
              <Skeleton className="mv-row-picture" h={54} r={7} w={96} />
              <span className="mv-row-text">
                <Skeleton h={12} w={`${88 - ((i * 11) % 30)}%`} />
                <Skeleton h={10} w="40%" />
              </span>
            </div>
          ))}
        </div>
      ) : none ? (
        <p className="pod-queue-none">
          {tc('podcasts', 'No other episodes yet.')}
        </p>
      ) : (
        <>
          <div className="mv-queue-list">{after.slice(0, shown).map(row)}</div>
          {shown < after.length && (
            <Button
              variant="ghost"
              size="sm"
              className="mv-queue-more"
              onClick={() => setShown((n) => n + STEP)}
            >
              {t('Show more')}
            </Button>
          )}
          {more.length > 0 && (
            <>
              <h3
                className={clsx(
                  'mv-queue-label',
                  after.length > 0 && 'pod-queue-after'
                )}
              >
                {t('More like this')}
              </h3>
              <div className="mv-queue-list">{more.map(row)}</div>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Under the description: others with the same guest, and other shows about the same. */
function More({ nav, video }: PartProps<PodcastNav>) {
  const { here, lib } = nav;
  const guest = here && withTitle(here, video.title, nav.there).guest;
  const [first] = guestsOf(guest ?? '');
  const key = videoKeyOf(video);
  const withGuest = useMemo(
    () =>
      first
        ? episodesWith(lib, first).filter((e) => videoKeyOf(e.row.v) !== key)
        : [],
    [lib, first, key]
  );
  const topic = topicsOf(here?.row.v ?? video)[0] ?? null;
  const alike = useMemo(() => {
    const about = topic === null ? lib.episodes : episodesAbout(lib, topic);
    const others = about.filter((e) => e.show !== here?.show);
    return variedOf(others, IN_ROW, 2);
  }, [lib, here, topic]);
  const notes = notesBeside(nav.notes ?? '', video.description);
  return (
    <div className="mv-more">
      {notes && <ShowNotes text={notes} />}
      <EpisodeShelf
        title={phrase('More with {name} ## a guest', { name: first ?? '' })}
        icon={<MicVocal />}
        to={podcastsPath(null, plainName(first ?? ''))}
        episodes={withGuest.slice(0, IN_ROW)}
        queue={withGuest}
        lib={lib}
      />
      <EpisodeShelf
        title={
          topic === null
            ? phrase('Other shows ## podcasts')
            : phrase('Other shows: {topic} ## podcasts', {
                topic: topicPhrase(topic),
              })
        }
        icon={topic === null ? <Podcast /> : <CategoryIcon id={topic} />}
        to={podcastsPath(topic)}
        episodes={alike}
        lib={lib}
      />
    </div>
  );
}

const UI = { Backdrop, Head, Queue, More };
