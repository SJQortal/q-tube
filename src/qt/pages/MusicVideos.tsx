// Music videos: all of Q-Tube's videos in the category Music, with a search and the kinds of music.
import { PlaySquare, Search, SearchX } from 'lucide-react';
import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from 'react';
import { GenreIcon } from '../components/music/GenreIcon';
import { MusicSearch } from '../components/music/MusicSearch';
import { MusicVideoCard } from '../components/music/MusicVideoCard';
import { SectionHead } from '../components/SectionHead';
import { Banner, Button, EmptyState, Skeleton } from '../components/ui';
import { VideoGridSkeleton } from '../components/VideoCard';
import { phrase, t, tc, tn, type Phrase } from '../lib/i18n.ts';
import {
  isOfKind,
  kindCounts,
  listVideos,
  musicGenreName,
  musicGenrePhrase,
  musicVideosPath,
  searchVideos,
  useMusicVideos,
  useVideoKinds,
  videoKeyOf,
  type MusicGenre,
} from '../lib/music';
import { cameBack, navigate } from '../lib/router';
import { errorText } from '../lib/store';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import { useShowChosen } from '../lib/useShowChosen';
import { Sentinel } from './Feed';

/** What was typed when the page was left: Back finds it there again. */
let left: { path: string; text: string } | null = null;
const leftText = (path: string): string | null => {
  // Opened anew, it has an empty field, also when Back comes to it later.
  if (!cameBack()) left = null;
  return left?.path === path ? left.text : null;
};
const PAGE = 48;

export function MusicVideos({
  genre = null,
  query = '',
}: {
  genre?: MusicGenre | null;
  query?: string;
}) {
  const path = musicVideosPath(genre, query);
  const list = useMusicVideos();
  const { videos } = list;
  const kinds = useVideoKinds(videos);
  usePullRefresh(() => refetchShown('music-videos'));
  const [text, setText] = useState(() => leftText(path) ?? query);
  // Back, or a link to another search: its words are in the field.
  const [asked, setAsked] = useState(query);
  if (asked !== query) {
    setAsked(query);
    setText(query);
  }
  const change = (typed: string) => {
    left = { path, text: typed };
    setText(typed);
  };
  const words = useDeferredValue(text.trim());
  const counts = useMemo(
    () =>
      kinds &&
      kindCounts(videos.map(({ v }) => kinds.get(videoKeyOf(v)) ?? [])),
    [videos, kinds]
  );
  const found = useMemo(() => {
    const some = words ? searchVideos(videos, kinds, words) : videos;
    return genre
      ? some.filter(({ v }) => isOfKind(kinds?.get(videoKeyOf(v)) ?? [], genre))
      : some;
  }, [videos, kinds, words, genre]);
  const kindName = genre && musicGenreName(genre);
  const onOpen = useCallback(() => {
    const title: Phrase = [phrase('Music videos')];
    if (genre) title.push(musicGenrePhrase(genre));
    if (words) title.push(`“${words}”`);
    listVideos(title, musicVideosPath(genre, words), found);
  }, [genre, words, found]);
  const row = useRef<HTMLDivElement>(null);
  useShowChosen(row, `${genre} ${counts !== null}`);
  const open = (g: MusicGenre | null) =>
    navigate(musicVideosPath(g, text), { replace: true });
  // The kinds are read a moment after the list.
  const waiting = list.loading || (genre !== null && !kinds && !list.error);
  return (
    <>
      <SectionHead
        icon={<PlaySquare />}
        title={t('Music videos')}
        sub={
          videos.length
            ? tn(
                videos.length,
                '{n} video. They pause your songs while they play.',
                '{n} videos. They pause your songs while they play.'
              )
            : t('Videos published in the category Music')
        }
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(typed) => {
              const to = musicVideosPath(genre, typed);
              if (to !== path) navigate(to);
            }}
            placeholder={t('Search music videos')}
            label={t('Search music videos')}
          />
        }
      />
      {videos.length > 0 && (
        <div
          ref={row}
          className="chips mv-chips"
          role="toolbar"
          aria-label={t('Kinds of music')}
        >
          <button
            type="button"
            className="chip"
            aria-pressed={!genre}
            onClick={() => open(null)}
          >
            {tc('genres', 'All')}
          </button>
          {counts
            ? counts.map(({ genre: g, videos: n }) => (
                <button
                  key={g}
                  type="button"
                  className="chip"
                  aria-pressed={g === genre}
                  aria-label={tn(
                    n,
                    '{genre}, {n} video',
                    '{genre}, {n} videos',
                    {
                      genre: musicGenreName(g),
                    }
                  )}
                  onClick={() => open(g === genre ? null : g)}
                >
                  <GenreIcon genre={g} /> {musicGenreName(g)}
                  <span className="mv-count">{n}</span>
                </button>
              ))
            : Array.from({ length: 9 }, (_, i) => (
                <Skeleton key={i} w={92} h={32} r={16} />
              ))}
        </div>
      )}
      {waiting ? (
        <VideoGridSkeleton />
      ) : list.error ? (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={() => void list.refetch()}>
              {t('Try again')}
            </Button>
          }
        >
          {errorText(list.error)}
        </Banner>
      ) : !videos.length ? (
        <EmptyState icon={<PlaySquare />} title={t('No music videos found')} />
      ) : !found.length ? (
        <EmptyState
          icon={<SearchX />}
          title={
            !kindName
              ? t('No music videos for “{words}”', { words })
              : words
                ? t('No music videos for “{words}” in {genre}', {
                    words,
                    genre: kindName,
                  })
                : t('No music videos in {genre} yet', { genre: kindName })
          }
          action={
            genre ? (
              <Button onClick={() => open(null)}>
                {words ? t('Look in all kinds') : t('All music videos')}
              </Button>
            ) : (
              <Button
                icon={<Search />}
                onClick={() =>
                  navigate(`/search?q=${encodeURIComponent(words)}`)
                }
              >
                {t('Search all of Q-Tube')}
              </Button>
            )
          }
        />
      ) : (
        <Grid key={`${genre} ${words}`} videos={found} onOpen={onOpen} />
      )}
    </>
  );
}

function Grid({
  videos,
  onOpen,
}: {
  videos: ReturnType<typeof useMusicVideos>['videos'];
  onOpen: () => void;
}) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <div className="video-grid">
        {videos.slice(0, shown).map(({ v }, i) => (
          <MusicVideoCard
            key={videoKeyOf(v)}
            v={v}
            delay={i % 24}
            onOpen={onOpen}
          />
        ))}
      </div>
      <Sentinel
        active={shown < videos.length}
        onVisible={() => setShown((n) => n + PAGE)}
      />
    </>
  );
}
