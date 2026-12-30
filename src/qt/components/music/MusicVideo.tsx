// A music video opened from Music: the Watch page with the look of Music around it. Its picture
// lights the top, its artist and its kinds lead further into Music, and the list it was opened from
// plays on after it (lib/music/videoList.ts).
import clsx from 'clsx';
import { AudioLines, ListVideo, MicVocal, Shuffle } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { duration, timeAgo } from '../../lib/format';
import { msg, phrase, t, tc, tp, tr } from '../../lib/i18n.ts';
import {
  afterThis,
  goOnWith,
  artistKey,
  artistPath,
  likeThis,
  listVideos,
  mixVideos,
  musicGenreName,
  musicGenrePhrase,
  musicPath,
  musicVideoPath,
  musicVideosPath,
  songsOfArtist,
  splitVideoTitle,
  useKnowsArtist,
  useMusic,
  useMusicVideos,
  useVideoKinds,
  useVideoList,
  videoKeyOf,
  type MusicGenre,
  type MusicVideo,
} from '../../lib/music';
import { scrollMotion } from '../../lib/motion';
import { useCard } from '../../lib/queries';
import { channelPath, Link } from '../../lib/router';
import { useSettings } from '../../lib/store';
import { markTransition } from '../../lib/transitions';
import type { VideoCard } from '../../lib/types';
import { WatchPage } from '../../pages/Watch';
import { ShelfLink } from '../ShelfLink';
import type { HeadProps, PartProps, WatchDisplay } from '../watchDisplay';
import { Avatar, Banner, Button, Skeleton, Switch } from '../ui';
import { Thumb, useVisible } from '../VideoCard';
import { GenreIcon } from './GenreIcon';
import { MusicVideoRow } from './MusicVideoRow';
import { SongRow } from './SongList';
import { SONG_ROW } from './songRow';
import { isLeaving, useListOf } from './useListOf';

/** What the Watch page shows and plays for a music video. */
interface MusicVideoNav extends WatchDisplay {
  /** The open one, as the node lists it; null when it is not in the category Music (any more). */
  here: MusicVideo | null;
  hereKey: string;
  /** What plays after it, all the way round its list. */
  after: readonly MusicVideo[];
  /** Those like it, which go on after a short list. */
  like: readonly MusicVideo[];
  loading: boolean;
  /** The list did not load: asks for it again. */
  retry: (() => void) | null;
  /** All music videos. */
  all: readonly MusicVideo[];
  kindsOf: (key: string) => readonly MusicGenre[];
}

const NONE: readonly MusicGenre[] = [];
/** The heading of a queue that no list gave. It is kept and compared in English: tr() shows it. */
const LIKE_THIS = msg('More like this');
/** The kinds that the last of those was made with: they say more once the songs are there. */
let madeWith: unknown = null;

export function MusicVideoPage({
  name,
  identifier,
}: {
  name: string;
  identifier: string;
}) {
  const metadataId = identifier.endsWith('_metadata')
    ? identifier
    : `${identifier}_metadata`;
  const hereKey = videoKeyOf({ name, metadataId });
  const { videos: all, loading, error, refetch } = useMusicVideos();
  const kinds = useVideoKinds(all);
  const kindsOf = useCallback(
    (key: string) => kinds?.get(key) ?? NONE,
    [kinds]
  );
  const byKey = useMemo(
    () => new Map(all.map((x) => [videoKeyOf(x.v), x])),
    [all]
  );
  const here = byKey.get(hereKey) ?? null;
  const { keys, listed } = useListOf(hereKey);
  const like = useMemo(
    () => () =>
      likeThis(here?.v ?? { name, metadataId, title: '' }, all, kindsOf),
    [here, name, metadataId, all, kindsOf]
  );
  // Opened from a link or another page: what is most like it plays next.
  useEffect(() => {
    if (!kinds || !all.length || isLeaving()) return;
    const list = useVideoList.getState();
    // Nothing of it was played yet.
    const isFirst =
      list.title === LIKE_THIS && list.keys[0] === hereKey && !list.ordered;
    if (list.keys.includes(hereKey) && !(isFirst && madeWith !== kinds)) return;
    madeWith = kinds;
    const v = here?.v ?? { name, metadataId, title: '' };
    listVideos(LIKE_THIS, null, [{ v: v as VideoCard, about: '' }, ...like()]);
  }, [listed, kinds, all, here, hereKey, name, metadataId, like]);
  const nav = useMemo<MusicVideoNav>(() => {
    const list = listed
      ? keys.flatMap((k) => (k === hereKey ? [null] : (byKey.get(k) ?? [])))
      : [];
    const at = list.indexOf(null);
    const after = afterThis(list, at).filter((x) => x !== null);
    const more = listed ? goOnWith(after, like) : [];
    return {
      look: 'music-video',
      pathOf: musicVideoPath,
      here,
      hereKey,
      after,
      like: more,
      loading,
      retry: error ? () => void refetch() : null,
      next: (after[0] ?? more[0])?.v ?? null,
      previous: (at > 0 && list[at - 1]?.v) || null,
      all,
      kindsOf,
      ui: UI,
    };
  }, [
    listed,
    keys,
    byKey,
    here,
    hereKey,
    like,
    loading,
    error,
    refetch,
    all,
    kindsOf,
  ]);
  return <WatchPage name={name} identifier={identifier} display={nav} />;
}

// ---------------------------------------------------------------- the parts of the page

/** The video's picture, out of focus, as light behind the top of the page. */
function Backdrop({ poster }: { poster?: string | null }) {
  return (
    <div className="mv-light" aria-hidden="true">
      {poster && <img key={poster} src={poster} alt="" draggable={false} />}
    </div>
  );
}

function Head({ nav, video, actions, subscribe }: HeadProps<MusicVideoNav>) {
  const { lib } = useMusic();
  const knows = useKnowsArtist();
  const { artist, title } = useMemo(
    () => splitVideoTitle(video.title, video.name, knows),
    [video.title, video.name, knows]
  );
  const kinds = nav.kindsOf(nav.hereKey);
  const key = artist ? artistKey(artist) : '';
  const inMusic = Boolean(key) && lib.artists.some((a) => a.key === key);
  return (
    <header className="mv-head">
      {artist && (
        <Link
          className="mv-artist"
          to={inMusic ? artistPath(artist) : musicVideosPath(null, artist)}
          data-tip={inMusic ? t('Open the artist') : t('Their music videos')}
        >
          <MicVocal aria-hidden="true" />
          <span className="truncate">{artist}</span>
        </Link>
      )}
      <h1 className="mv-title" title={video.title}>
        {title}
      </h1>
      {kinds.length > 0 && (
        <div className="mv-kinds">
          {kinds.map((g) => (
            <Link key={g} className="chip" to={musicVideosPath(g)}>
              <GenreIcon genre={g} /> {musicGenreName(g)}
            </Link>
          ))}
        </div>
      )}
      <div className="mv-bar">
        <Link to={channelPath(video.name)} className="mv-channel">
          <Avatar name={video.name} size={36} ring="play" />
          <span className="mv-channel-text">
            <b className="truncate">{video.name}</b>
            {video.created ? (
              <span className="muted">{timeAgo(video.created)}</span>
            ) : null}
          </span>
        </Link>
        {subscribe}
        {actions}
      </div>
      {/* Where the queue is far below the video. */}
      {nav.next && (
        <section className="mv-next" aria-label={tc('in the queue', 'Next')}>
          <span className="mv-queue-label">{tc('in the queue', 'Next')}</span>
          <QueueRow v={nav.next} />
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
    </header>
  );
}

/** One video of the queue, like a song in a list. */
const QueueRow = memo(function QueueRow({
  v,
  playing,
}: {
  v: VideoCard;
  playing?: boolean;
}) {
  const [ref, visible] = useVisible<HTMLAnchorElement>('300px');
  const { data: card } = useCard(v.name, v.metadataId, visible);
  const knows = useKnowsArtist();
  const { artist, title } = splitVideoTitle(
    card?.title || v.title,
    v.name,
    knows
  );
  const by = artist && artistKey(artist) !== artistKey(v.name) ? artist : null;
  return (
    <Link
      ref={ref}
      to={musicVideoPath(v.name, v.metadataId)}
      className={clsx('mv-row', playing && 'playing')}
      aria-current={playing ? 'true' : undefined}
      onClick={(e) => markTransition(e.currentTarget.querySelector('.vthumb'))}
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
        <b className="clamp-2">{title}</b>
        <span className="truncate">{by ? `${by} · ${v.name}` : v.name}</span>
      </span>
      {card?.duration ? (
        <span className="mv-row-time">{duration(card.duration)}</span>
      ) : null}
    </Link>
  );
});

/** The queue shows this many at first, and this many more each time. */
const STEP = 25;

function Queue({ nav }: { nav: MusicVideoNav }) {
  const { title: called, to, ordered } = useVideoList();
  const title = called === LIKE_THIS ? tr(called) : tp(called);
  const autoplay = useSettings((s) => s.autoplayNext);
  const update = useSettings((s) => s.update);
  const [shown, setShown] = useState(STEP);
  const { after, like, here } = nav;
  const mixed = ordered !== null;
  const empty = !after.length && !like.length;
  return (
    <section className="mv-queue" aria-label={t('Queue')}>
      {here && (
        <>
          <h3 className="mv-queue-label">{t('Now playing')}</h3>
          <QueueRow v={here.v} playing />
        </>
      )}
      <div className="mv-queue-head">
        <div className="mv-queue-title">
          <h3 className="mv-queue-label">{tc('in the queue', 'Next')}</h3>
          {title &&
            (to ? (
              <ShelfLink to={to}>{title}</ShelfLink>
            ) : (
              <span className="truncate">{title}</span>
            ))}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className={clsx('mv-mix', mixed && 'on')}
          icon={<Shuffle />}
          aria-pressed={mixed}
          disabled={after.length < 2}
          onClick={() => mixVideos(!mixed, nav.hereKey)}
        >
          {t('Shuffle')}
        </Button>
        <span
          className="mv-autoplay"
          data-tip={t('Play the next video when this one ends')}
        >
          {t('Autoplay')}
          <Switch
            checked={autoplay}
            onChange={(v) => update({ autoplayNext: v })}
            label={t('Autoplay the next video')}
          />
        </span>
      </div>
      <div className="mv-queue-list">
        {after.slice(0, shown).map(({ v }) => (
          <QueueRow key={videoKeyOf(v)} v={v} />
        ))}
        {empty &&
          nav.loading &&
          Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="mv-row" aria-hidden="true">
              <span className="mv-row-picture">
                <Skeleton h="100%" r={8} />
              </span>
              <span className="mv-row-text">
                <Skeleton w="80%" h={12} />
                <Skeleton w="45%" h={10} style={{ marginTop: 7 }} />
              </span>
            </div>
          ))}
      </div>
      {empty && nav.retry && (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={nav.retry}>
              {t('Try again')}
            </Button>
          }
        >
          {t('The music videos did not load.')}
        </Banner>
      )}
      {like.length > 0 && shown >= after.length && (
        <>
          <h3 className="mv-queue-label">{tr(LIKE_THIS)}</h3>
          <div className="mv-queue-list">
            {like.slice(0, STEP).map(({ v }) => (
              <QueueRow key={videoKeyOf(v)} v={v} />
            ))}
          </div>
        </>
      )}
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
    </section>
  );
}

/** So many songs of the artist under the video. */
const SONGS = 5;
/** Under the description: the artist's songs, and other videos to go on with. */
function More({ nav, video }: PartProps<MusicVideoNav>) {
  const { lib } = useMusic();
  const knows = useKnowsArtist();
  const { artist } = splitVideoTitle(video.title, video.name, knows);
  const key = artistKey(artist ?? video.name);
  const songs = useMemo(() => songsOfArtist(lib, key), [lib, key]);
  const { all, hereKey, kindsOf } = nav;
  const kind = kindsOf(hereKey)[0];
  const others = useMemo(
    () => all.filter((x) => videoKeyOf(x.v) !== hereKey),
    [all, hereKey]
  );
  const channel = video.name.toLowerCase();
  const ofChannel = useMemo(
    () => others.filter((x) => x.v.name.toLowerCase() === channel),
    [others, channel]
  );
  const ofKind = useMemo(
    () =>
      kind
        ? others.filter(
            (x) =>
              x.v.name.toLowerCase() !== channel &&
              kindsOf(videoKeyOf(x.v)).includes(kind)
          )
        : [],
    [others, kind, channel, kindsOf]
  );
  const artistName = lib.artists.find((a) => a.key === key)?.name;
  return (
    <div className="mv-more">
      {artistName && songs.length > 0 && (
        <section className="mv-songs">
          <div className="shelf-head">
            <MicVocal />
            <h2>
              <ShelfLink to={artistPath(artistName)}>
                {t('Songs by {artist}', { artist: artistName })}
              </ShelfLink>
            </h2>
          </div>
          {songs.slice(0, SONGS).map((s, i) => (
            <div key={s.key} style={{ height: SONG_ROW }}>
              <SongRow songs={songs} index={i} />
            </div>
          ))}
        </section>
      )}
      <MusicVideoRow
        title={phrase('More from {name}', { name: video.name })}
        to={musicVideosPath(null, video.name)}
        videos={ofChannel}
      />
      {kind ? (
        <MusicVideoRow
          title={phrase('More {genre}', { genre: musicGenrePhrase(kind) })}
          to={musicVideosPath(kind)}
          videos={ofKind}
        />
      ) : (
        <MusicVideoRow
          title={phrase('New music videos')}
          to={musicPath('videos')}
          videos={others}
        />
      )}
    </div>
  );
}

const UI = { Backdrop, Head, Queue, More };
