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
import { useMemo, useRef, useState } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { MusicSearch } from '../components/music/MusicSearch';
import {
  EpisodeCard,
  EpisodeList,
  EpisodeShelf,
  Kicker,
} from '../components/podcasts/Episodes';
import { listEpisodes } from '../components/podcasts/listEpisodes';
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
import { T } from '../components/T';
import { Thumb } from '../components/VideoCard';
import { useDismissed } from '../lib/continueDismissed';
import { showChannel, useHiddenKeys } from '../lib/hidden';
import { isHiddenName } from '../lib/hiddenNames';
import { continueItems } from '../lib/homeSections';
import { phrase, t, tc, tn } from '../lib/i18n.ts';
import { ownNode } from '../lib/missingDetails';
import { forgetList } from '../lib/music/videoList';
import { videoKeyOf } from '../lib/music/videoQueue';
import { num } from '../lib/format';
import { withTitle } from '../lib/podcasts/episodes';
import {
  aboutIn,
  howMany,
  isAbout,
  sameShows,
  searchEpisodes,
  searchShows,
  topicName,
  topicPhrase,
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
  IN_ROW,
  showsIn,
  topicsIn,
  useHeld,
  useHomeRows,
  useLookBack,
  useOlder,
  usePodcasts,
  useShow,
  useWithWords,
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
          title={t('There is no such page in Podcasts')}
          action={
            <Button onClick={() => navigate(PODCASTS_PATH)}>
              {t('Open Podcasts')}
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
          {t('Try again')}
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
    <div className="pod-list" role="status" aria-label={t('Loading episodes')}>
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

/** "123", and "123+" while older ones are missing. */
const atLeast = (n: number, whole: boolean): string =>
  `${num(n)}${whole ? '' : '+'}`;

/** After the last one that is known, where the older ones do not come by themselves. */
function LookBack({ whole, n }: { whole: boolean; n: number }) {
  const { lookBack, looking, error } = useLookBack(n);
  if (whole || ownNode) return null;
  return (
    <div className="pod-older">
      {error ? <p className="faint">{errorText(error)}</p> : null}
      <Button loading={looking} onClick={lookBack}>
        {t('Look for older ones')}
      </Button>
    </div>
  );
}

const keyOfTopic = (x: { topic: PodcastTopic }): string => String(x.topic);
/** The topics that have some, and the interviews. `onPick`: they choose what the page shows; without it they are links. */
function Topics({
  lib,
  whole,
  fresh,
  topic = null,
  onPick,
}: {
  lib: PodcastLibrary;
  /** No older ones are missing. */
  whole: boolean;
  fresh: number;
  topic?: PodcastTopic | null;
  onPick?: (topic: PodcastTopic | null) => void;
}) {
  // The counts go up while older ones come; the topics stay where they are.
  const counts = useHeld(topicsIn(lib), keyOfTopic, Infinity, fresh);
  const row = useRef<HTMLDivElement>(null);
  useShowChosen(row, `${topic} ${counts.length}`);
  return (
    <div
      ref={row}
      className="chips mv-chips pod-topics"
      role={onPick ? 'toolbar' : 'navigation'}
      aria-label={t('Topics')}
    >
      {onPick && (
        <button
          type="button"
          className="chip"
          aria-pressed={!topic}
          onClick={() => onPick(null)}
        >
          {tc('topics', 'All')}
        </button>
      )}
      {!counts.length &&
        Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} w={104} h={32} r={16} />
        ))}
      {counts.map(({ topic: id, episodes: n }) => {
        const inner = (
          <>
            <TopicIcon topic={id} /> {topicName(id)}
            <span className="mv-count">{atLeast(n, whole)}</span>
          </>
        );
        const label = t('{topic}, {episodes}', {
          topic: topicName(id),
          episodes: howMany(n, 'episode', whole, true),
        });
        return onPick ? (
          <button
            key={id}
            type="button"
            className="chip"
            aria-pressed={id === topic}
            aria-label={label}
            onClick={() => onPick(id === topic ? null : id)}
          >
            {inner}
          </button>
        ) : (
          <Link
            key={id}
            to={podcastsPath(id)}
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
      title={tc('podcasts', 'Shows')}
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
const keyOfShow = (s: PodcastShow): string => s.key;

function Home() {
  const { lib, loading, whole, fresh, error, refetch } = usePodcasts();
  const { text, change, words, forget } = useSearchText(PODCASTS_PATH, '');
  useOlder(words !== '');
  const shows = useHeld(showsIn(lib), keyOfShow, SHOWS_IN_ROW, fresh);
  return (
    <>
      <SectionHead
        icon={<Podcast />}
        title={t('Podcasts')}
        back={false}
        sub={
          lib.episodes.length
            ? tn(
                shows.length,
                '{episodes} of {n} show, and interviews',
                '{episodes} of {n} shows, and interviews',
                {
                  episodes: howMany(
                    lib.episodes.length,
                    'episode',
                    whole,
                    ownNode
                  ),
                }
              )
            : t('Shows, episodes and interviews')
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(typed) => {
              if (!typed.trim()) return;
              forget();
              navigate(podcastsPath(null, typed));
            }}
            placeholder={t('Shows, episodes, guests')}
            label={t('Search in Podcasts')}
          />
        }
      />
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : !loading && !lib.episodes.length ? (
        <EmptyState icon={<Podcast />} title={t('No podcasts found')}>
          {t('Your node may still be learning what is published.')}
        </EmptyState>
      ) : words ? (
        <Found lib={lib} words={words} fresh={fresh} />
      ) : (
        <Rows
          lib={lib}
          shows={shows}
          loading={loading}
          whole={whole}
          fresh={fresh}
        />
      )}
    </>
  );
}

function Rows({
  lib,
  shows,
  loading,
  whole,
  fresh,
}: {
  lib: PodcastLibrary;
  shows: readonly PodcastShow[];
  loading: boolean;
  whole: boolean;
  fresh: number;
}) {
  const { newest, interviews, topics } = useHomeRows(lib, fresh);
  // Hundreds of cards at once would hold the page up: the lower rows come as they are near.
  const [shown, setShown] = useState(TOPICS_AT_ONCE);
  return (
    <>
      <Topics lib={lib} whole={whole} fresh={fresh} />
      {newest[0] ? (
        <Feature
          e={newest[0]}
          show={lib.showOf.get(newest[0].show) ?? null}
          onOpen={() =>
            listEpisodes(
              phrase('New episodes'),
              podcastsPath(null),
              newest,
              newest[0]
            )
          }
        />
      ) : (
        <div
          className="pod-feature wait"
          role="status"
          aria-label={t('Loading')}
        />
      )}
      <Continue lib={lib} />
      <EpisodeShelf
        title={phrase('New episodes')}
        icon={<Radio />}
        to={podcastsPath(null)}
        episodes={newest.slice(1)}
        queue={newest}
        lib={lib}
        loading={loading}
      />
      <ShowShelf shows={shows.slice(0, SHOWS_IN_ROW)} />
      <EpisodeShelf
        title={phrase('Interviews')}
        icon={<MicVocal />}
        to={podcastsPath('interviews')}
        episodes={interviews}
        queue={episodesAbout(lib, 'interviews')}
        lib={lib}
      />
      {topics.slice(0, shown).map(({ topic, episodes }) => (
        <EpisodeShelf
          key={topic}
          title={topicPhrase(topic)}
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
  const { v } = listed.row;
  const { data: card } = useCard(v.name, v.metadataId, true);
  const e = withTitle(listed, card?.title);
  const text = aboutIn(listed.row);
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
          <Mic aria-hidden="true" /> {t('Latest episode')} ·{' '}
          <Ago at={v.created} />
        </span>
        <b className="pod-feature-title clamp-2">{e.title}</b>
        <Kicker e={e} show={show} />
        {text && <span className="pod-ep-about clamp-2">{text}</span>}
        <span className="btn btn-primary btn-sm pod-play" aria-hidden="true">
          <Play fill="currentColor" /> {tc('verb', 'Play')}
        </span>
      </span>
    </Link>
  );
}

/** What goes on after it is its own show: not the other ones that were left, nor the list it was opened from before. */
const openAlone = (e: PodcastEpisode): void => forgetList(videoKeyOf(e.row.v));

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
      title={t('Continue listening')}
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
            onOpen={openAlone}
          />
        </div>
      ))}
    </ShelfRow>
  );
}

/** What has the words: the shows first, then the episodes. */
function Found({
  lib,
  words,
  fresh,
}: {
  lib: PodcastLibrary;
  words: string;
  fresh: number;
}) {
  const shows = useMemo(() => searchShows(showsIn(lib), words), [lib, words]);
  const episodes = useMemo(() => searchEpisodes(lib, words), [lib, words]);
  const node = useWithWords(words);
  return (
    <>
      {node.error ? (
        <NotLoaded error={node.error} retry={node.refetch} />
      ) : null}
      {shows.length || episodes.length ? (
        <FoundList
          key={words}
          lib={lib}
          words={words}
          shows={shows}
          episodes={episodes}
          whole={node.whole}
          fresh={fresh}
          head
        />
      ) : !lib.episodes.length || node.asking ? (
        <RowsWait />
      ) : (
        !node.error && (
          <EmptyState
            icon={<SearchX />}
            title={t('Nothing in Podcasts for “{words}”', { words })}
          />
        )
      )}
    </>
  );
}

/** Shows and episodes with the words. Shows that are found only later do not push the episodes down. */
function FoundList({
  lib,
  words,
  topic = null,
  shows: all,
  episodes,
  whole,
  fresh,
  head = false,
}: {
  lib: PodcastLibrary;
  words: string;
  topic?: PodcastTopic | null;
  shows: readonly PodcastShow[];
  episodes: readonly PodcastEpisode[];
  whole: boolean;
  fresh: number;
  head?: boolean;
}) {
  const [above] = useState(all.length > 0 || !episodes.length);
  const shows = useHeld(all, keyOfShow, SHOWS_IN_ROW, fresh);
  const shelf = (
    <ShowShelf shows={shows.slice(0, SHOWS_IN_ROW)} to={showsPath(words)} />
  );
  return (
    <>
      {above && shelf}
      {episodes.length > 0 && (
        <>
          {head && <ListHead n={atLeast(episodes.length, whole)} />}
          <EpisodeList
            episodes={episodes}
            lib={lib}
            title={[
              ...(topic === null ? [] : [topicPhrase(topic)]),
              `“${words}”`,
            ]}
            to={podcastsPath(topic, words)}
            fresh={fresh}
            end={!above && shelf}
          />
        </>
      )}
    </>
  );
}

const ListHead = ({ n }: { n: string }) => (
  <div className="shelf-head pod-list-head">
    <Mic />
    <h2>{tc('podcasts', 'Episodes')}</h2>
    <span className="faint">{n}</span>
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
  const { lib, loading, whole: all, fresh, error, refetch } = usePodcasts();
  const { text, change, words } = useSearchText(path, query);
  useOlder(true);
  const node = useWithWords(words);
  const whole = all || (words !== '' && node.whole);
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
  const open = (to: PodcastTopic | null) =>
    navigate(podcastsPath(to, text), { replace: true });
  const episodes = howMany(
    found.length,
    'episode',
    whole,
    words !== '' || ownNode
  );
  return (
    <>
      <SectionHead
        icon={topic ? <TopicIcon topic={topic} /> : <Mic />}
        title={name ?? tc('podcasts', 'Episodes')}
        sub={
          loading
            ? t('Podcasts and interviews')
            : words
              ? t('{episodes} for “{words}”', { episodes, words })
              : whole || ownNode
                ? t('{episodes}, the newest first', { episodes })
                : episodes
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(typed) => {
              const to = podcastsPath(topic, typed);
              if (to !== path) navigate(to);
            }}
            placeholder={t('Search episodes and guests')}
            label={t('Search episodes')}
          />
        }
      />
      {!error && (
        <Topics
          lib={lib}
          whole={all}
          fresh={fresh}
          topic={topic}
          onPick={open}
        />
      )}
      {!error && node.error ? (
        <NotLoaded error={node.error} retry={node.refetch} />
      ) : null}
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : loading ||
        // Nothing yet, and more to come: the words are looked for, or the older ones are on their way.
        (!found.length &&
          !shows.length &&
          (words ? node.asking : ownNode && !all)) ? (
        <RowsWait />
      ) : !found.length && !shows.length ? (
        <>
          <EmptyState
            icon={<SearchX />}
            title={
              words
                ? name
                  ? t('No episodes for “{words}” in {topic}', {
                      words,
                      topic: name,
                    })
                  : t('No episodes for “{words}”', { words })
                : name
                  ? t('No episodes in {topic} yet', { topic: name })
                  : t('No episodes in Podcasts yet')
            }
            action={
              topic !== null && (
                <Button onClick={() => open(null)}>
                  {words ? t('Look in all topics') : t('All episodes')}
                </Button>
              )
            }
          />
          {!words && <LookBack whole={all} n={0} />}
        </>
      ) : words ? (
        <FoundList
          key={`${topic} ${words}`}
          lib={lib}
          words={words}
          topic={topic}
          shows={shows}
          episodes={found}
          whole={whole}
          fresh={fresh}
        />
      ) : (
        <EpisodeList
          key={topic}
          episodes={found}
          lib={lib}
          title={topic === null ? phrase('Episodes ## podcasts') : topicPhrase(topic)}
          to={podcastsPath(topic)}
          fresh={fresh}
          end={<LookBack whole={all} n={found.length} />}
        />
      )}
    </>
  );
}

function Shows({ query = '' }: { query?: string }) {
  const path = showsPath(query);
  const { lib, loading, whole, fresh, error, refetch } = usePodcasts();
  const { text, change, words } = useSearchText(path, query);
  useOlder(true);
  const shows = showsIn(lib);
  const found = useMemo(
    () => (words ? searchShows(shows, words) : shows),
    [shows, words]
  );
  return (
    <>
      <SectionHead
        icon={<Podcast />}
        title={tc('podcasts', 'Shows')}
        sub={
          shows.length
            ? whole
              ? tn(
                  shows.length,
                  '{n} shows, the ones with new episodes first',
                  '{n} shows, the ones with new episodes first'
                )
              : tn(
                  shows.length,
                  '{n}+ shows, the ones with new episodes first',
                  '{n}+ shows, the ones with new episodes first'
                )
            : t('Podcasts with several episodes')
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(typed) => {
              const to = showsPath(typed);
              if (to !== path) navigate(to);
            }}
            placeholder={t('Search shows')}
            label={t('Search shows')}
          />
        }
      />
      {error ? (
        <NotLoaded error={error} retry={refetch} />
      ) : loading || (!found.length && ownNode && !whole) ? (
        <div
          className="pod-shows"
          role="status"
          aria-label={t('Loading shows')}
        >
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
          title={
            words ? t('No shows for “{words}”', { words }) : t('No shows yet')
          }
          action={
            words && (
              <Button onClick={() => navigate(podcastsPath(null, words))}>
                {t('Look in the episodes')}
              </Button>
            )
          }
        />
      ) : (
        <ShowGrid key={words} shows={found} whole={whole} fresh={fresh} />
      )}
    </>
  );
}

const SHOWS_AT_ONCE = 60;
function ShowGrid({
  shows: all,
  whole,
  fresh,
}: {
  shows: readonly PodcastShow[];
  whole: boolean;
  fresh: number;
}) {
  const [shown, setShown] = useState(SHOWS_AT_ONCE);
  const shows = useHeld(all, keyOfShow, shown, fresh);
  return (
    <>
      <div className="pod-shows">
        {shows.slice(0, shown).map((s) => (
          <ShowCard key={s.key} show={s} />
        ))}
      </div>
      <Sentinel
        active={shown < shows.length}
        onVisible={() => setShown((n) => n + SHOWS_AT_ONCE)}
      />
      {shown >= shows.length && <LookBack whole={whole} n={shows.length} />}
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
  useOlder(false);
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
      for (const id of topicsOf(e.row.v)) of.set(id, (of.get(id) ?? 0) + 1);
    return [...of]
      .filter(([, n]) => n >= (show?.episodes.length ?? 0) * TOPIC_SHARE)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => id);
  }, [show]);
  const others = useMemo(
    () => (show?.named ? sameShows(lib.shows, show) : []),
    [lib, show]
  );
  if (hidden)
    return (
      <EmptyState
        icon={<EyeOff />}
        title={t('You hid {name}', { name: channel })}
        action={
          <Button onClick={() => showChannel(channel)}>
            {t('Show again')}
          </Button>
        }
      >
        {t('Its episodes do not show while it is hidden.')}
      </EmptyState>
    );
  if (error && !show) return <NotLoaded error={error} retry={refetch} />;
  if (!show)
    return loading ? (
      <>
        <div
          className="pod-hero"
          role="status"
          aria-label={t('Loading the show')}
        >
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
        title={t('This show is not in Podcasts')}
        action={
          <div className="row gap-8" style={{ justifyContent: 'center' }}>
            <Button onClick={() => navigate(channelPath(channel))}>
              {t('Open the channel')}
            </Button>
            <Button variant="ghost" onClick={() => navigate(PODCASTS_PATH)}>
              {t('Open Podcasts')}
            </Button>
          </div>
        }
      >
        {t('It may have been deleted, or your node has not heard of it yet.')}
      </EmptyState>
    );
  const newest = show.episodes[0].row.v;
  // Its older episodes are on their way: the first of them is not known yet.
  const waits = !complete && !error;
  const fromFirst = order === 'old' && !words;
  const play = () => {
    listEpisodes(show.title, path, episodes, episodes[0]);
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
            <Podcast aria-hidden="true" /> {t('Podcast')}
          </span>
          <h1>{show.title}</h1>
          <p className="pod-hero-by">
            {show.title !== show.channel || show.part ? (
              <T
                text="Published by <a>{name}</a>"
                tags={{
                  a: (x) => <Link to={channelPath(show.channel)}>{x}</Link>,
                }}
                vars={{ name: show.channel }}
              />
            ) : (
              <Link to={channelPath(show.channel)}>
                {t('Open the channel')}
              </Link>
            )}
            <span className="mu-fact">
              {howMany(show.episodes.length, 'episode', complete, true)}
            </span>
            <span className="mu-fact">
              <T
                text="Newest {when}"
                vars={{ when: <Ago at={newest.created} /> }}
              />
            </span>
          </p>
          {!show.part && about && (
            <p className="pod-hero-about clamp-2" title={about}>
              {about}
            </p>
          )}
          {topics.length > 0 && (
            <div className="mv-kinds">
              {topics.map((id) => (
                <Link key={id} className="chip" to={podcastsPath(id)}>
                  <CategoryIcon id={id} /> {topicName(id)}
                </Link>
              ))}
            </div>
          )}
          {others.length > 0 && (
            <p className="pod-hero-by">
              <T
                text="Also published by {names}"
                vars={{
                  names: others.map((s, i) => (
                    <span key={s.key}>
                      {i > 0 && ', '}
                      <Link to={showPath(s)}>{s.channel}</Link>
                    </span>
                  )),
                }}
              />
            </p>
          )}
        </div>
      </header>
      <div className="pod-tools">
        <Button
          variant="primary"
          size="sm"
          icon={<Play fill="currentColor" />}
          disabled={!episodes.length || (waits && fromFirst)}
          onClick={play}
        >
          {fromFirst && !error ? t('Play from the first') : tc('verb', 'Play')}
        </Button>
        <Segmented<Order>
          value={order}
          options={[
            { value: 'new', label: t('Newest') },
            { value: 'old', label: t('Oldest') },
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
          placeholder={t('Search this show')}
          label={t('Search in {title}', { title: show.title })}
        />
      </div>
      {error && !complete ? <NotLoaded error={error} retry={refetch} /> : null}
      {waits && (fromFirst || !episodes.length) ? (
        <RowsWait />
      ) : episodes.length ? (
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
          title={t('No episodes of {title} for “{words}”', {
            title: show.title,
            words,
          })}
        />
      )}
    </>
  );
}
