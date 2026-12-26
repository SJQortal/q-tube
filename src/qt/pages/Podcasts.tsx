// Podcasts: the first page with its rows, the list of all episodes by topic, the shows, and the
// page of one show.
import {
  EyeOff,
  History,
  Mic,
  MicVocal,
  Play,
  Podcast,
  Radio,
  SearchX,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { MusicSearch } from '../components/music/MusicSearch';
import {
  EpisodeCard,
  EpisodeList,
  EpisodeShelf,
  Kicker,
} from '../components/podcasts/Episodes';
import { ShowArt, ShowCard } from '../components/podcasts/ShowArt';
import { useSearchText } from '../components/podcasts/useSearchText';
import { Waves } from '../components/podcasts/Waves';
import { SectionHead } from '../components/SectionHead';
import { ShelfRow } from '../components/ShelfRow';
import {
  Banner,
  Button,
  EmptyState,
  Segmented,
  Skeleton,
} from '../components/ui';
import { Ago } from '../components/Ago';
import { Thumb } from '../components/VideoCard';
import { useDismissed } from '../lib/continueDismissed';
import { showChannel, useHiddenKeys } from '../lib/hidden';
import { isHiddenName } from '../lib/hiddenNames';
import { continueItems } from '../lib/homeSections';
import { listVideos } from '../lib/music/videoList';
import { videoKeyOf } from '../lib/music/videoQueue';
import { count } from '../lib/music/words';
import { withTitle } from '../lib/podcasts/episodes';
import {
  aboutLine,
  isAbout,
  sameShows,
  searchEpisodes,
  searchShows,
  topicName,
  topicsOf,
} from '../lib/podcasts/library';
import {
  podcastPageOf,
  podcastsPath,
  PODCASTS_PATH,
  podcastVideoPath,
  showPath,
  showsPath,
  type PodcastPage,
  type PodcastTopic,
} from '../lib/podcasts/paths';
import {
  episodesAbout,
  homeRows,
  IN_ROW,
  showsIn,
  topicsIn,
  usePodcasts,
  useShow,
  type PodcastEpisode,
  type PodcastLibrary,
  type PodcastShow,
} from '../lib/podcasts/queries';
import { useCard, useChannelDescription, useHistory } from '../lib/queries';
import { channelPath, Link, navigate } from '../lib/router';
import { errorText } from '../lib/store';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import { markTransition } from '../lib/transitions';
import { useShowChosen } from '../lib/useShowChosen';
import { Sentinel } from './Feed';

export function PodcastsPage({ path }: { path: string }) {
  const page = useMemo(() => podcastPageOf(path), [path]);
  usePullRefresh(() => refetchShown('podcasts', 'podcast-show'));
  // The topics and words are one page: its field keeps the focus, its chips their place.
  const one = page?.page === 'all' || page?.page === 'shows';
  return (
    <div className="podcasts">
      <Shown key={one ? page.page : path} page={page} />
    </div>
  );
}

function Shown({ page }: { page: PodcastPage | null }) {
  switch (page?.page) {
    case 'home':
      return <Home />;
    case 'all':
      return <AllEpisodes topic={page.topic ?? null} query={page.query} />;
    case 'shows':
      return <Shows query={page.query} />;
    case 'show':
      return <ShowPage channel={page.channel} part={page.part} />;
    default:
      return (
        <EmptyState
          icon={<Podcast />}
          title="There is no such page in Podcasts"
          action={
            <Button onClick={() => navigate(PODCASTS_PATH)}>
              Open Podcasts
            </Button>
          }
        />
      );
  }
}

// ---------------------------------------------------------------- parts of the pages

function NotLoaded({ error, retry }: { error: unknown; retry: () => unknown }) {
  return (
    <Banner
      tone="danger"
      action={
        <Button size="sm" onClick={() => void retry()}>
          Try again
        </Button>
      }
    >
      {errorText(error)}
    </Banner>
  );
}

/** Rows on their way. */
function RowsWait() {
  return (
    <div className="pod-list" role="status" aria-label="Loading episodes">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="pod-ep wait">
          <span className="pod-ep-main">
            <Skeleton className="vthumb" h="auto" />
            <span className="pod-ep-text col gap-8">
              <Skeleton h={11} w="22%" />
              <Skeleton h={16} w={`${76 - ((i * 13) % 30)}%`} />
              <Skeleton h={11} w="88%" />
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

const TopicIcon = ({ topic }: { topic: PodcastTopic }) =>
  topic === 'interviews' ? <MicVocal /> : <CategoryIcon id={topic} />;

/** The topics that have some, and the interviews. `onPick`: they choose what the page shows; without it they are links. */
function Topics({
  lib,
  topic = null,
  onPick,
}: {
  lib: PodcastLibrary;
  topic?: PodcastTopic | null;
  onPick?: (topic: PodcastTopic | null) => void;
}) {
  const counts = topicsIn(lib);
  const row = useRef<HTMLDivElement>(null);
  useShowChosen(row, `${topic} ${counts.length}`);
  return (
    <div
      ref={row}
      className="chips mv-chips pod-topics"
      role={onPick ? 'toolbar' : 'navigation'}
      aria-label="Topics"
    >
      {onPick && (
        <button
          type="button"
          className="chip"
          aria-pressed={!topic}
          onClick={() => onPick(null)}
        >
          All
        </button>
      )}
      {!counts.length &&
        Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} w={104} h={32} r={16} />
        ))}
      {counts.map(({ topic: t, episodes: n }) => {
        const inner = (
          <>
            <TopicIcon topic={t} /> {topicName(t)}
            <span className="mv-count">{n}</span>
          </>
        );
        const label = `${topicName(t)}, ${count(n, 'episode')}`;
        return onPick ? (
          <button
            key={t}
            type="button"
            className="chip"
            aria-pressed={t === topic}
            aria-label={label}
            onClick={() => onPick(t === topic ? null : t)}
          >
            {inner}
          </button>
        ) : (
          <Link
            key={t}
            to={podcastsPath(t)}
            className="chip"
            aria-label={label}
          >
            {inner}
          </Link>
        );
      })}
    </div>
  );
}

function ShowShelf({
  shows,
  to = showsPath(),
}: {
  shows: readonly PodcastShow[];
  to?: string;
}) {
  if (!shows.length) return null;
  return (
    <ShelfRow
      title="Shows"
      to={to}
      icon={<Podcast />}
      count={shows.length}
      first={shows[0].key}
      trackClass="pod-shows-track"
    >
      {shows.map((s) => (
        <ShowCard key={s.key} show={s} />
      ))}
    </ShelfRow>
  );
}

// ---------------------------------------------------------------- the first page

const SHOWS_IN_ROW = 24;
const TOPICS_AT_ONCE = 2;

function Home() {
  const { lib, loading, error, refetch } = usePodcasts();
  const { text, change, words, forget } = useSearchText(PODCASTS_PATH, '');
  const shows = showsIn(lib);
  return (
    <>
      <SectionHead
        icon={<Podcast />}
        title="Podcasts"
        back={false}
        sub={
          lib.episodes.length
            ? `${count(lib.episodes.length, 'episode')} of ${count(shows.length, 'show')}, and interviews`
            : 'Shows, episodes and interviews'
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(t) => {
              if (!t.trim()) return;
              forget();
              navigate(podcastsPath(null, t));
            }}
            placeholder="Shows, episodes, guests"
            label="Search in Podcasts"
          />
        }
      />
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : !loading && !lib.episodes.length ? (
        <EmptyState icon={<Podcast />} title="No podcasts found">
          Your node may still be learning what is published.
        </EmptyState>
      ) : words ? (
        <Found lib={lib} words={words} />
      ) : (
        <Rows lib={lib} shows={shows} loading={loading} />
      )}
    </>
  );
}

function Rows({
  lib,
  shows,
  loading,
}: {
  lib: PodcastLibrary;
  shows: readonly PodcastShow[];
  loading: boolean;
}) {
  const { newest, interviews, topics } = homeRows(lib);
  // Hundreds of cards at once would hold the page up: the lower rows come as they are near.
  const [shown, setShown] = useState(TOPICS_AT_ONCE);
  return (
    <>
      <Topics lib={lib} />
      {newest[0] ? (
        <Feature
          e={newest[0]}
          show={lib.showOf.get(newest[0].show) ?? null}
          onOpen={() =>
            listVideos(
              'New episodes',
              podcastsPath(null),
              newest.map((e) => e.row)
            )
          }
        />
      ) : (
        <div className="pod-feature wait" role="status" aria-label="Loading" />
      )}
      <Continue lib={lib} />
      <EpisodeShelf
        title="New episodes"
        icon={<Radio />}
        to={podcastsPath(null)}
        episodes={newest.slice(1)}
        queue={newest}
        lib={lib}
        loading={loading}
      />
      <ShowShelf shows={shows.slice(0, SHOWS_IN_ROW)} />
      <EpisodeShelf
        title="Interviews"
        icon={<MicVocal />}
        to={podcastsPath('interviews')}
        episodes={interviews}
        queue={episodesAbout(lib, 'interviews')}
        lib={lib}
      />
      {topics.slice(0, shown).map(({ topic, episodes }) => (
        <EpisodeShelf
          key={topic}
          title={topicName(topic)}
          icon={<CategoryIcon id={topic} />}
          to={podcastsPath(topic)}
          episodes={episodes}
          queue={episodesAbout(lib, topic)}
          lib={lib}
        />
      ))}
      <Sentinel
        active={shown < topics.length}
        onVisible={() => setShown((n) => n + TOPICS_AT_ONCE)}
      />
    </>
  );
}

/** The newest episode, large. */
function Feature({
  e: listed,
  show,
  onOpen,
}: {
  e: PodcastEpisode;
  show: PodcastShow | null;
  onOpen: () => void;
}) {
  const { v, about } = listed.row;
  const { data: card } = useCard(v.name, v.metadataId, true);
  const e = withTitle(listed, card?.title);
  const text = aboutLine(about);
  return (
    <Link
      to={podcastVideoPath(v.name, v.metadataId)}
      className="pod-feature"
      onClick={(ev) => {
        onOpen();
        markTransition(ev.currentTarget.querySelector('.vthumb'));
      }}
    >
      <Waves className="pod-waves" />
      <Thumb
        name={v.name}
        metadataId={v.metadataId}
        durationSec={card?.duration}
        visible
        extracts={card?.extracts ?? 0}
        clip={card?.clip}
      />
      <span className="pod-feature-text">
        <span className="pod-new">
          <Mic aria-hidden="true" /> Latest episode · <Ago at={v.created} />
        </span>
        <b className="pod-feature-title clamp-2">{e.title}</b>
        <Kicker e={e} show={show} />
        {text && <span className="pod-ep-about clamp-2">{text}</span>}
        <span className="btn btn-primary btn-sm pod-play" aria-hidden="true">
          <Play fill="currentColor" /> Play
        </span>
      </span>
    </Link>
  );
}

/** Episodes that were begun and are not finished. */
function Continue({ lib }: { lib: PodcastLibrary }) {
  const { data: history } = useHistory();
  const dismissed = useDismissed();
  const begun = useMemo(
    () =>
      continueItems(history, dismissed).flatMap((h) => {
        const e = lib.episodeOf.get(videoKeyOf(h));
        return e ? [{ e, progress: h.progress }] : [];
      }),
    [history, dismissed, lib]
  );
  if (!begun.length) return null;
  const row = begun.slice(0, IN_ROW);
  return (
    <ShelfRow
      title="Continue listening"
      icon={<History />}
      count={row.length}
      first={videoKeyOf(row[0].e.row.v)}
      continued
    >
      {row.map(({ e, progress }, i) => (
        <div key={videoKeyOf(e.row.v)} className="shelf-item">
          <EpisodeCard
            e={e}
            show={lib.showOf.get(e.show) ?? null}
            delay={i}
            progress={progress}
            // What goes on after it is its own show, not the other ones that were left.
            onOpen={() => listVideos('', null, [])}
          />
        </div>
      ))}
    </ShelfRow>
  );
}

/** What has the words: the shows first, then the episodes. */
function Found({ lib, words }: { lib: PodcastLibrary; words: string }) {
  const shows = useMemo(() => searchShows(showsIn(lib), words), [lib, words]);
  const episodes = useMemo(() => searchEpisodes(lib, words), [lib, words]);
  if (!lib.episodes.length) return <RowsWait />;
  if (!shows.length && !episodes.length)
    return (
      <EmptyState
        icon={<SearchX />}
        title={`Nothing in Podcasts for “${words}”`}
      />
    );
  return (
    <>
      <ShowShelf shows={shows.slice(0, SHOWS_IN_ROW)} to={showsPath(words)} />
      {episodes.length > 0 && (
        <>
          <ListHead n={episodes.length} />
          <EpisodeList
            key={words}
            episodes={episodes}
            lib={lib}
            title={`“${words}”`}
            to={podcastsPath(null, words)}
          />
        </>
      )}
    </>
  );
}

const ListHead = ({ n, action }: { n: number; action?: ReactNode }) => (
  <div className="shelf-head pod-list-head">
    <Mic />
    <h2>Episodes</h2>
    <span className="faint">{n}</span>
    <span className="grow" />
    {action}
  </div>
);

// ---------------------------------------------------------------- all episodes, and all shows

function AllEpisodes({
  topic,
  query = '',
}: {
  topic: PodcastTopic | null;
  query?: string;
}) {
  const path = podcastsPath(topic, query);
  const { lib, loading, error, refetch } = usePodcasts();
  const { text, change, words } = useSearchText(path, query);
  const found = useMemo(() => {
    if (!words) return topic ? episodesAbout(lib, topic) : lib.episodes;
    const some = searchEpisodes(lib, words);
    return topic ? some.filter((e) => isAbout(e, topic)) : some;
  }, [lib, words, topic]);
  const shows = useMemo(
    () => (words && !topic ? searchShows(showsIn(lib), words) : []),
    [lib, words, topic]
  );
  const name = topic === null ? null : topicName(topic);
  const open = (t: PodcastTopic | null) =>
    navigate(podcastsPath(t, text), { replace: true });
  return (
    <>
      <SectionHead
        icon={topic ? <TopicIcon topic={topic} /> : <Mic />}
        title={name ?? 'Episodes'}
        sub={
          loading
            ? 'Podcasts and interviews'
            : `${count(found.length, 'episode')}${words ? ` for “${words}”` : ', the newest first'}`
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(t) => {
              const to = podcastsPath(topic, t);
              if (to !== path) navigate(to);
            }}
            placeholder="Search episodes and guests"
            label="Search episodes"
          />
        }
      />
      {!error && <Topics lib={lib} topic={topic} onPick={open} />}
      <ShowShelf shows={shows.slice(0, SHOWS_IN_ROW)} to={showsPath(words)} />
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : loading ? (
        <RowsWait />
      ) : !found.length ? (
        <EmptyState
          icon={<SearchX />}
          title={
            words
              ? `No episodes for “${words}”${name ? ` in ${name}` : ''}`
              : `No episodes in ${name ?? 'Podcasts'} yet`
          }
          action={
            topic !== null && (
              <Button onClick={() => open(null)}>
                {words ? 'Look in all topics' : 'All episodes'}
              </Button>
            )
          }
        />
      ) : (
        <EpisodeList
          key={`${topic} ${words}`}
          episodes={found}
          lib={lib}
          title={[name ?? 'Episodes', words && `“${words}”`]
            .filter(Boolean)
            .join(' · ')}
          to={podcastsPath(topic, words)}
        />
      )}
    </>
  );
}

function Shows({ query = '' }: { query?: string }) {
  const path = showsPath(query);
  const { lib, loading, error, refetch } = usePodcasts();
  const { text, change, words } = useSearchText(path, query);
  const shows = showsIn(lib);
  const found = useMemo(
    () => (words ? searchShows(shows, words) : shows),
    [shows, words]
  );
  const [shown, setShown] = useState(60);
  return (
    <>
      <SectionHead
        icon={<Podcast />}
        title="Shows"
        sub={
          shows.length
            ? `${count(shows.length, 'show')}, the ones with new episodes first`
            : 'Podcasts with several episodes'
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(t) => {
              const to = showsPath(t);
              if (to !== path) navigate(to);
            }}
            placeholder="Search shows"
            label="Search shows"
          />
        }
      />
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : loading ? (
        <div className="pod-shows" role="status" aria-label="Loading shows">
          {Array.from({ length: 18 }, (_, i) => (
            <div key={i} className="pod-show">
              <Skeleton className="pod-art" h="auto" />
              <Skeleton h={13} w="80%" />
            </div>
          ))}
        </div>
      ) : !found.length ? (
        <EmptyState
          icon={<SearchX />}
          title={words ? `No shows for “${words}”` : 'No shows yet'}
          action={
            words && (
              <Button onClick={() => navigate(podcastsPath(null, words))}>
                Look in the episodes
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="pod-shows">
            {found.slice(0, shown).map((s) => (
              <ShowCard key={s.key} show={s} />
            ))}
          </div>
          <Sentinel
            active={shown < found.length}
            onVisible={() => setShown((n) => n + 60)}
          />
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- one show

type Order = 'new' | 'old';
/** The order each show was left in, until the app is closed. */
const orders = new Map<string, Order>();
/** A show is about a topic when at least so many of its episodes are. */
const TOPIC_SHARE = 0.15;

function ShowPage({ channel, part }: { channel: string; part: string }) {
  const path = showPath({ channel, part });
  const hidden = isHiddenName(useHiddenKeys(), channel);
  const { lib } = usePodcasts();
  const { show, loading, complete, error, refetch } = useShow(channel, part);
  const { data: about } = useChannelDescription(channel);
  const { text, change, words } = useSearchText(path, '');
  const [order, setOrder] = useState<Order>(() => orders.get(path) ?? 'new');
  const episodes = useMemo(() => {
    if (!show) return [];
    const some = words
      ? searchEpisodes({ episodes: show.episodes, shows: [show] }, words)
      : show.episodes;
    return order === 'old' && !words ? [...some].reverse() : some;
  }, [show, words, order]);
  const topics = useMemo(() => {
    const of = new Map<number, number>();
    for (const e of show?.episodes ?? [])
      for (const t of topicsOf(e.row.v)) of.set(t, (of.get(t) ?? 0) + 1);
    return [...of]
      .filter(([, n]) => n >= (show?.episodes.length ?? 0) * TOPIC_SHARE)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([t]) => t);
  }, [show]);
  const others = useMemo(
    () => (show?.named ? sameShows(lib.shows, show) : []),
    [lib, show]
  );
  if (hidden)
    return (
      <EmptyState
        icon={<EyeOff />}
        title={`You hid ${channel}`}
        action={
          <Button onClick={() => showChannel(channel)}>Show again</Button>
        }
      >
        Its episodes do not show while it is hidden.
      </EmptyState>
    );
  if (error) return <NotLoaded error={error} retry={refetch} />;
  if (!show)
    return loading ? (
      <>
        <div className="pod-hero" role="status" aria-label="Loading the show">
          <Skeleton className="pod-art pod-hero-art" h="auto" />
          <div className="pod-hero-text">
            <Skeleton h={28} w="46%" />
            <Skeleton h={13} w="30%" />
          </div>
        </div>
        <RowsWait />
      </>
    ) : (
      <EmptyState
        icon={<Podcast />}
        title="This show is not in Podcasts"
        action={
          <div className="row gap-8" style={{ justifyContent: 'center' }}>
            <Button onClick={() => navigate(channelPath(channel))}>
              Open the channel
            </Button>
            <Button variant="ghost" onClick={() => navigate(PODCASTS_PATH)}>
              Open Podcasts
            </Button>
          </div>
        }
      >
        It may have been deleted, or your node has not heard of it yet.
      </EmptyState>
    );
  const newest = show.episodes[0].row.v;
  const play = () => {
    listVideos(
      show.title,
      path,
      episodes.map((e) => e.row)
    );
    const { name, metadataId } = episodes[0].row.v;
    navigate(podcastVideoPath(name, metadataId));
  };
  return (
    <>
      <header className="pod-hero">
        <Waves className="pod-waves" />
        <ShowArt show={show} size={200} className="pod-hero-art" />
        <div className="pod-hero-text">
          <span className="pod-new">
            <Podcast aria-hidden="true" /> Podcast
          </span>
          <h1>{show.title}</h1>
          <p className="pod-hero-by">
            {show.title !== show.channel || show.part ? 'Published by ' : ''}
            <Link to={channelPath(show.channel)}>
              {show.title !== show.channel || show.part
                ? show.channel
                : 'Open the channel'}
            </Link>
            <span className="mu-fact">
              {complete
                ? count(show.episodes.length, 'episode')
                : `${show.episodes.length}+ episodes`}
            </span>
            <span className="mu-fact">
              Newest <Ago at={newest.created} />
            </span>
          </p>
          {!show.part && about && (
            <p className="pod-hero-about clamp-2" title={about}>
              {about}
            </p>
          )}
          {topics.length > 0 && (
            <div className="mv-kinds">
              {topics.map((t) => (
                <Link key={t} className="chip" to={podcastsPath(t)}>
                  <CategoryIcon id={t} /> {topicName(t)}
                </Link>
              ))}
            </div>
          )}
          {others.length > 0 && (
            <p className="pod-hero-by">
              Also published by{' '}
              {others.map((s, i) => (
                <span key={s.key}>
                  {i > 0 && ', '}
                  <Link to={showPath(s)}>{s.channel}</Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </header>
      <div className="pod-tools">
        <Button
          variant="primary"
          size="sm"
          icon={<Play fill="currentColor" />}
          disabled={!episodes.length}
          onClick={play}
        >
          {order === 'old' && !words ? 'Play from the first' : 'Play'}
        </Button>
        <Segmented<Order>
          value={order}
          options={[
            { value: 'new', label: 'Newest' },
            { value: 'old', label: 'Oldest' },
          ]}
          onChange={(o) => {
            orders.set(path, o);
            setOrder(o);
          }}
        />
        <span className="grow" />
        <MusicSearch
          text={text}
          onChange={change}
          onSubmit={() => {}}
          placeholder="Search this show"
          label={`Search in ${show.title}`}
        />
      </div>
      {episodes.length ? (
        <EpisodeList
          key={`${order} ${words}`}
          episodes={episodes}
          lib={lib}
          title={show.title}
          to={path}
          own
        />
      ) : (
        <EmptyState
          icon={<SearchX />}
          title={`No episodes of ${show.title} for “${words}”`}
        />
      )}
    </>
  );
}
