// Music: its first page with the search, and the pages of its rows, genres, artists, albums and
// songs (lib/music/paths.ts has their addresses). The player is not here: it is in Shell, and plays
// on whatever page is open.
import {
  ArrowLeft,
  DiscAlbum,
  EyeOff,
  Heart,
  History,
  LayoutGrid,
  ListEnd,
  MicVocal,
  Music,
  Pause,
  Play,
  PlaySquare,
  Search,
  Shuffle,
  SearchX,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Ago } from '../components/Ago';
import { GenreIcon } from '../components/music/GenreIcon';
import {
  AlbumCard,
  ArtistCard,
  CardsWait,
  GenreTile,
  SongCard,
} from '../components/music/MusicCards';
import { LikeSong } from '../components/music/MusicControls';
import { SongCover } from '../components/music/SongCover';
import { SongList, SongRow } from '../components/music/SongList';
import { SongMenu } from '../components/music/SongMenu';
import { SONG_ROW } from '../components/music/songRow';
import { SectionHead } from '../components/SectionHead';
import { ShelfRow } from '../components/ShelfRow';
import {
  Banner,
  Button,
  EmptyState,
  IconButton,
  Skeleton,
} from '../components/ui';
import { VideoCard, VideoGridSkeleton } from '../components/VideoCard';
import { bytes } from '../lib/format';
import { showChannel, useChannelHidden } from '../lib/hidden';
import {
  albumsOfArtist,
  albumsOfGenre,
  artistKey,
  artistLabel,
  artistPath,
  clearPlayed,
  forgetPlayed,
  genrePath,
  MUSIC_PATH,
  musicGenreName,
  musicPageOf,
  musicPath,
  musicSearchPath,
  searchMusic,
  songsOfArtist,
  songsOfGenre,
  SOURCE_NAMES,
  useAlbumTracks,
  useLikedSongs,
  useMusic,
  useMusicVideos,
  useRecentSongs,
  type Album,
  type Artist,
  type MusicData,
  type MusicFile,
  type MusicGenre,
  type MusicPage as Page,
  type Song,
} from '../lib/music';
import {
  addToQueue,
  playOrPause,
  playSongs,
  useSongState,
} from '../lib/music/player';
import { refreshMusic, useMusicLists } from '../lib/music/store';
import { count } from '../lib/music/words';
import { cameBack, channelPath, goBack, Link, navigate } from '../lib/router';
import { scrollerOf } from '../lib/scroller';
import { confirmDialog, errorText, useSettings } from '../lib/store';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import { GridEnd, Sentinel, Shelf } from './Feed';

export function MusicPage({ path }: { path: string }) {
  const page = useMemo(() => musicPageOf(path), [path]);
  usePullRefresh(refreshMusic);
  return <Shown key={path} page={page} />;
}

function Shown({ page }: { page: Page | null }) {
  switch (page?.page) {
    case 'home':
      return <MusicHome path={MUSIC_PATH} query="" />;
    case 'search':
      return (
        <MusicHome path={musicSearchPath(page.query)} query={page.query} />
      );
    case 'new':
      return <NewSongs />;
    case 'genres':
      return <Genres />;
    case 'albums':
      return <Albums />;
    case 'artists':
      return <Artists />;
    case 'videos':
      return <Videos />;
    case 'liked':
      return <Liked />;
    case 'recent':
      return <Recent />;
    case 'genre':
      return <GenrePage genre={page.genre} />;
    case 'artist':
      return <ArtistPage artist={page.artist} />;
    case 'album':
      return (
        <AlbumPage
          name={page.name}
          identifier={page.identifier}
          track={page.track}
        />
      );
    case 'song':
      return <SongPage name={page.name} identifier={page.identifier} />;
    default:
      return (
        <EmptyState
          icon={<Music />}
          title="There is no such page in Music"
          action={
            <Button onClick={() => navigate(MUSIC_PATH)}>Open Music</Button>
          }
        />
      );
  }
}

// ---------------------------------------------------------------- parts of the pages

/** The node did not give the lists, and none are kept from before. */
function NotLoaded({ retry }: { retry: () => void }) {
  return (
    <Banner
      tone="danger"
      action={
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      }
    >
      Music did not load. Your node may be busy or offline.
    </Banner>
  );
}

/** Rows on their way. */
function SongsWait({ n = 10 }: { n?: number }) {
  return (
    <div role="status" aria-label="Loading songs">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="song-row wait" style={{ height: SONG_ROW }}>
          <Skeleton w={44} h={44} r={4} />
          <span className="sr-text col gap-8">
            <Skeleton h={12} w={`${48 - ((i * 7) % 20)}%`} />
            <Skeleton h={10} w={`${30 - ((i * 5) % 12)}%`} />
          </span>
        </div>
      ))}
    </div>
  );
}

function GridWait({ className }: { className?: string }) {
  return (
    <div className="mu-grid" role="status" aria-label="Loading">
      <CardsWait n={18} className={className} />
    </div>
  );
}

/** A list in its order, or mixed. */
function PlayAll({ songs }: { songs: readonly Song[] }) {
  if (!songs.length) return null;
  return (
    <>
      <Button
        variant="primary"
        size="sm"
        icon={<Play fill="currentColor" />}
        onClick={() => playSongs(songs, { start: 0, shuffle: false })}
      >
        Play
      </Button>
      {songs.length > 1 && (
        <Button
          size="sm"
          icon={<Shuffle />}
          onClick={() => playSongs(songs, { shuffle: true })}
        >
          Shuffle
        </Button>
      )}
    </>
  );
}

/** Cards of a long list, more of them as its end comes near. */
function Growing<T extends { key: string }>({
  items,
  className,
  children,
}: {
  items: readonly T[];
  className?: string;
  children: (item: T) => ReactNode;
}) {
  const [shown, setShown] = useState(60);
  return (
    <>
      <div className={className ? `mu-grid ${className}` : 'mu-grid'}>
        {items.slice(0, shown).map(children)}
      </div>
      <Sentinel
        active={shown < items.length}
        onVisible={() => setShown((n) => n + 60)}
      />
    </>
  );
}

const albumCard = (a: Album) => <AlbumCard key={a.key} album={a} />;
const artistCard = (a: Artist) => <ArtistCard key={a.key} artist={a} />;

function AlbumShelf({
  albums,
  title = 'Albums',
  to,
}: {
  albums: readonly Album[];
  title?: string;
  to?: string;
}) {
  if (!albums.length) return null;
  return (
    <ShelfRow
      title={title}
      to={to}
      icon={<DiscAlbum />}
      count={albums.length}
      first={albums[0].key}
      trackClass="mu-track"
    >
      {albums.map(albumCard)}
    </ShelfRow>
  );
}

function ArtistShelf({
  artists,
  to,
}: {
  artists: readonly Artist[];
  to?: string;
}) {
  if (!artists.length) return null;
  return (
    <ShelfRow
      title="Artists"
      to={to}
      icon={<MicVocal />}
      count={artists.length}
      first={artists[0].key}
      trackClass="mu-track artists"
    >
      {artists.map(artistCard)}
    </ShelfRow>
  );
}

/** The heading of songs that stand under something else. */
function SongsHead({ n, title = 'Songs' }: { n: number; title?: string }) {
  return (
    <div className="section-head mu-songs-head">
      <Music />
      <h2>{title}</h2>
      <span className="faint">{n ? count(n, 'song') : ''}</span>
    </div>
  );
}

// ---------------------------------------------------------------- the first page, and the search

/** What was typed on a page when it was left: Back finds it there again. */
let left: { path: string; text: string } | null = null;

const HOME_ALBUMS = 20;
const HOME_ARTISTS = 24;
const HOME_SONGS = 24;
/** So many new songs of one publisher at most: somebody who publishes an album does not fill the row. */
const OF_ONE = 4;

function newestMixed(songs: readonly Song[]): Song[] {
  const of = new Map<string, number>();
  const out: Song[] = [];
  for (const s of songs) {
    const n = of.get(s.name) ?? 0;
    if (n >= OF_ONE) continue;
    of.set(s.name, n + 1);
    if (out.push(s) === HOME_SONGS) break;
  }
  return out;
}

/** The first page. `query`: it is the page of that search. Typing looks for it at once; Enter gives it an address. */
function MusicHome({ path, query }: { path: string; query: string }) {
  const music = useMusic();
  const [text, setText] = useState(() =>
    cameBack() && left?.path === path ? left.text : query
  );
  const input = useRef<HTMLInputElement>(null);
  const change = (t: string) => {
    left = { path, text: t };
    setText(t);
  };
  const words = useDeferredValue(text.trim());
  const { songs, albums } = music.lib;
  return (
    <div className="music-page">
      <SectionHead
        icon={<Music />}
        title="Music"
        sub={
          songs.length
            ? `${count(songs.length, 'song')} and ${count(albums.length, 'album')} from Ear-Bump, Q-Music and Q-Share`
            : 'Songs from Ear-Bump, Q-Music and Q-Share'
        }
        back={Boolean(query)}
        actions={
          <form
            className="input-wrap mu-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const to = musicSearchPath(text);
              input.current?.blur();
              if (to === path) return;
              // The words go to the page of the search: Back shows this one as it was before them.
              left = null;
              navigate(to);
            }}
          >
            <Search aria-hidden="true" />
            <input
              ref={input}
              className="input"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              placeholder="Songs, artists, albums"
              aria-label="Search in Music"
              value={text}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape' || !text) return;
                e.preventDefault();
                e.stopPropagation();
                change('');
              }}
            />
            {text && (
              <span className="input-trail">
                <IconButton
                  label="Clear"
                  size="sm"
                  onClick={() => {
                    change('');
                    input.current?.focus();
                  }}
                >
                  <X />
                </IconButton>
              </span>
            )}
          </form>
        }
      />
      {music.failed ? (
        <NotLoaded retry={music.retry} />
      ) : words ? (
        <Found music={music} words={words} />
      ) : (
        <Rows music={music} />
      )}
    </div>
  );
}

function Rows({ music }: { music: MusicData }) {
  const { lib, loading } = music;
  const liked = useLikedSongs(music);
  const recent = useRecentSongs(music);
  const played = useMemo(() => recent.songs.slice(0, 16), [recent.songs]);
  const fresh = useMemo(() => newestMixed(lib.songs), [lib.songs]);
  const videos = useMusicVideos();
  return (
    <>
      <div className="mu-quick">
        <Button
          size="sm"
          variant="primary"
          icon={<Shuffle />}
          disabled={!lib.songs.length}
          onClick={() => playSongs(lib.songs, { shuffle: true })}
        >
          Shuffle all
        </Button>
        <Link to={musicPath('liked')} className="btn btn-sm">
          <Heart />
          Liked songs
          {liked.songs.length > 0 && (
            <span className="faint">{liked.songs.length}</span>
          )}
        </Link>
        <Link to={musicPath('recent')} className="btn btn-sm">
          <History />
          Recently played
        </Link>
      </div>
      <Missing />
      {played.length > 0 && (
        <ShelfRow
          title="Recently played"
          to={musicPath('recent')}
          icon={<History />}
          count={played.length}
          first={played[0].key}
          trackClass="mu-track"
        >
          {played.map((s, i) => (
            <SongCard key={s.key} songs={played} index={i} />
          ))}
        </ShelfRow>
      )}
      {(loading || fresh.length > 0) && (
        <ShelfRow
          title="New songs"
          to={musicPath('new')}
          icon={<Sparkles />}
          count={fresh.length}
          first={fresh[0]?.key}
          trackClass="mu-track songs"
        >
          {loading
            ? Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="song-row wait">
                  <Skeleton w={44} h={44} r={4} />
                  <span className="sr-text col gap-8">
                    <Skeleton h={12} w="60%" />
                    <Skeleton h={10} w="40%" />
                  </span>
                </div>
              ))
            : fresh.map((s, i) => (
                <SongRow key={s.key} songs={fresh} index={i} />
              ))}
        </ShelfRow>
      )}
      {lib.genres.length > 0 && (
        <ShelfRow
          title="Genres"
          to={musicPath('genres')}
          icon={<LayoutGrid />}
          count={lib.genres.length}
          trackClass="mu-track genres"
        >
          {lib.genres.map((g) => (
            <GenreTile key={g.genre} {...g} />
          ))}
        </ShelfRow>
      )}
      {loading ? (
        <ShelfRow
          title="Albums"
          icon={<DiscAlbum />}
          count={0}
          trackClass="mu-track"
        >
          <CardsWait />
        </ShelfRow>
      ) : (
        <AlbumShelf
          albums={lib.albums.slice(0, HOME_ALBUMS)}
          to={musicPath('albums')}
        />
      )}
      {loading ? (
        <ShelfRow
          title="Artists"
          icon={<MicVocal />}
          count={0}
          trackClass="mu-track artists"
        >
          <CardsWait className="mu-artist" />
        </ShelfRow>
      ) : (
        <ArtistShelf
          artists={lib.artists.slice(0, HOME_ARTISTS)}
          to={musicPath('artists')}
        />
      )}
      <Shelf
        title="Music videos"
        to={musicPath('videos')}
        icon={<PlaySquare />}
        items={videos.items.slice(0, 16)}
        loading={videos.isLoading}
      />
    </>
  );
}

/** One of the lists never came, the others did: what is missing, and once more. */
function Missing() {
  const { failed, at, reading } = useMusicLists();
  const never = failed.filter((s) => !at[s]);
  if (!never.length || reading) return null;
  return (
    <div className="mu-note">
      <Banner
        tone="warning"
        action={
          <Button size="sm" onClick={() => void refreshMusic()}>
            Try again
          </Button>
        }
      >
        The music of {never.map((s) => SOURCE_NAMES[s]).join(' and ')} did not
        load.
      </Banner>
    </div>
  );
}

function Found({
  music: { lib, loading },
  words,
}: {
  music: MusicData;
  words: string;
}) {
  const { songs, albums, artists } = useMemo(
    () => searchMusic(lib, words),
    [lib, words]
  );
  if (loading) return <SongsWait />;
  const everywhere = (
    <Button
      size="sm"
      icon={<Search />}
      onClick={() => navigate(`/search?q=${encodeURIComponent(words)}`)}
    >
      Search all of Q-Tube
    </Button>
  );
  if (!songs.length && !albums.length && !artists.length)
    return (
      <EmptyState
        icon={<SearchX />}
        title={`Nothing in Music for “${words}”`}
        action={everywhere}
      >
        Try fewer words, or only the artist’s name.
      </EmptyState>
    );
  return (
    <>
      <ArtistShelf artists={artists.slice(0, HOME_ARTISTS)} />
      <AlbumShelf albums={albums.slice(0, 40)} />
      {songs.length > 0 && (
        <>
          <SongsHead n={songs.length} />
          <SongList songs={songs} label={`Songs for “${words}”`} />
        </>
      )}
      <div className="row mt-24" style={{ justifyContent: 'center' }}>
        {everywhere}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- the pages of the rows

function NewSongs() {
  const { lib, loading, failed, retry } = useMusic();
  return (
    <>
      <SectionHead
        icon={<Sparkles />}
        title="New songs"
        sub={
          lib.songs.length
            ? `${count(lib.songs.length, 'song')}, the newest first`
            : undefined
        }
        actions={<PlayAll songs={lib.songs} />}
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <SongsWait />
      ) : (
        <SongList songs={lib.songs} label="New songs" />
      )}
    </>
  );
}

function Genres() {
  const { lib, loading, failed, retry } = useMusic();
  return (
    <>
      <SectionHead
        icon={<LayoutGrid />}
        title="Genres"
        sub="Songs whose publisher named no genre are in all other lists"
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : (
        <div className="mu-genres">
          {loading
            ? Array.from({ length: 18 }, (_, i) => (
                <span key={i} className="skeleton mu-genre" />
              ))
            : lib.genres.map((g) => <GenreTile key={g.genre} {...g} />)}
        </div>
      )}
    </>
  );
}

function Albums() {
  const { lib, loading, failed, retry } = useMusic();
  return (
    <>
      <SectionHead
        icon={<DiscAlbum />}
        title="Albums"
        sub={
          lib.albums.length
            ? `${count(lib.albums.length, 'album')} from Q-Share, the newest first`
            : undefined
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <GridWait />
      ) : (
        <Growing items={lib.albums}>{albumCard}</Growing>
      )}
    </>
  );
}

function Artists() {
  const { lib, loading, failed, retry } = useMusic();
  return (
    <>
      <SectionHead
        icon={<MicVocal />}
        title="Artists"
        sub={
          lib.artists.length
            ? `${count(lib.artists.length, 'artist')}, those with the most songs first`
            : undefined
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <GridWait className="mu-artist" />
      ) : (
        <Growing items={lib.artists} className="artists">
          {artistCard}
        </Growing>
      )}
    </>
  );
}

function Videos() {
  const videos = useMusicVideos();
  usePullRefresh(() => refetchShown('feed'));
  const { items } = videos;
  return (
    <>
      <SectionHead
        icon={<PlaySquare />}
        title="Music videos"
        sub="Videos published in the category Music. They pause your songs while they play."
      />
      {videos.isLoading ? (
        <VideoGridSkeleton />
      ) : videos.isError && !items.length ? (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={() => void videos.refetch()}>
              Try again
            </Button>
          }
        >
          {errorText(videos.error)}
        </Banner>
      ) : !items.length && !videos.hasNextPage ? (
        <EmptyState icon={<PlaySquare />} title="No music videos found" />
      ) : (
        <>
          <div className="video-grid">
            {items.map((v, i) => (
              <VideoCard
                key={`${v.name}/${v.identifier}`}
                v={v}
                delay={i % 24}
              />
            ))}
          </div>
          <GridEnd feed={videos} />
        </>
      )}
    </>
  );
}

function Liked() {
  const music = useMusic();
  const { songs, ready } = useLikedSongs(music);
  return (
    <>
      <SectionHead
        icon={<Heart />}
        title="Liked songs"
        sub={`${songs.length ? `${count(songs.length, 'song')} · ` : ''}Kept on this device`}
        actions={<PlayAll songs={songs} />}
      />
      {!ready ? (
        <SongsWait />
      ) : songs.length ? (
        <SongList songs={songs} label="Liked songs" />
      ) : (
        <EmptyState
          icon={<Heart />}
          title="No liked songs yet"
          action={
            <Button onClick={() => navigate(MUSIC_PATH)}>Browse Music</Button>
          }
        >
          Press the heart of a song and you find it here again.
        </EmptyState>
      )}
    </>
  );
}

const forget = (s: Song) => forgetPlayed(s.key);

function Recent() {
  const music = useMusic();
  const { songs, ready } = useRecentSongs(music);
  const keeps = useSettings((s) => s.keepHistory);
  return (
    <>
      <SectionHead
        icon={<History />}
        title="Recently played"
        sub="The last 100 songs, kept on this device"
        actions={
          songs.length > 0 && (
            <>
              <PlayAll songs={songs} />
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 />}
                onClick={async () => {
                  const r = await confirmDialog({
                    title: 'Clear the songs you played?',
                    body: 'Only this list. Your liked songs stay.',
                    confirmLabel: 'Clear',
                    tone: 'danger',
                  });
                  if (r.ok) clearPlayed();
                }}
              >
                Clear
              </Button>
            </>
          )
        }
      />
      {!ready ? (
        <SongsWait />
      ) : songs.length ? (
        <SongList
          songs={songs}
          label="Recently played"
          onRemove={forget}
          removeLabel="Remove from this list"
        />
      ) : (
        <EmptyState
          icon={<History />}
          title={keeps ? 'Nothing played yet' : 'Watch history is off'}
          action={
            <Button onClick={() => navigate(keeps ? MUSIC_PATH : '/settings')}>
              {keeps ? 'Browse Music' : 'Open Settings'}
            </Button>
          }
        >
          {keeps
            ? 'Songs you play show here.'
            : 'While it is off in Settings, the songs you play are not kept either.'}
        </EmptyState>
      )}
    </>
  );
}

// ---------------------------------------------------------------- one genre, artist, album, song

function GenrePage({ genre }: { genre: MusicGenre }) {
  const { lib, loading, failed, retry } = useMusic();
  const songs = useMemo(() => songsOfGenre(lib, genre), [lib, genre]);
  const albums = useMemo(() => albumsOfGenre(lib, genre), [lib, genre]);
  const has = [
    songs.length && count(songs.length, 'song'),
    albums.length && count(albums.length, 'album'),
  ].filter(Boolean);
  return (
    <>
      <SectionHead
        icon={<GenreIcon genre={genre} />}
        title={musicGenreName(genre)}
        sub={has.join(' · ')}
        actions={<PlayAll songs={songs} />}
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <SongsWait />
      ) : !has.length ? (
        <EmptyState
          icon={<GenreIcon genre={genre} />}
          title={`Nothing in ${musicGenreName(genre)} yet`}
          action={
            <Button onClick={() => navigate(musicPath('genres'))}>
              All genres
            </Button>
          }
        />
      ) : (
        <>
          <AlbumShelf albums={albums} />
          {songs.length > 0 && (
            <>
              {albums.length > 0 && <SongsHead n={0} />}
              <SongList
                songs={songs}
                label={`${musicGenreName(genre)} songs`}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

/** The top of the page of one artist, album or song: its picture and what is known of it. */
function Hero({
  cover,
  round,
  title,
  children,
  actions,
}: {
  cover: MusicFile | null | undefined;
  round?: boolean;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mu-hero">
      <IconButton
        className="section-back"
        label="Back"
        onClick={() => goBack()}
      >
        <ArrowLeft />
      </IconButton>
      <SongCover
        cover={cover}
        className={round ? 'mu-hero-cover round' : 'mu-hero-cover'}
      />
      <div className="mu-hero-text">
        <h1 className="clamp-2">{title}</h1>
        {children}
      </div>
      {actions && <div className="mu-hero-actions">{actions}</div>}
    </div>
  );
}

function HeroWait() {
  return (
    <div className="mu-hero" role="status" aria-label="Loading">
      <Skeleton className="mu-hero-cover" h="auto" />
      <div className="mu-hero-text col gap-12">
        <Skeleton h={26} w="min(340px, 80%)" />
        <Skeleton h={14} w="min(200px, 50%)" />
      </div>
    </div>
  );
}

/** Published by a channel that is hidden: nothing of it shows, also not from a link. */
function HiddenHere({ name }: { name: string }) {
  return (
    <EmptyState
      icon={<EyeOff />}
      title={`You hid ${name}`}
      action={<Button onClick={() => showChannel(name)}>Show again</Button>}
    >
      Its music does not show while it is hidden.
    </EmptyState>
  );
}

/** A link to something that is in none of the lists (any more, or not yet). */
function NotHere({ what }: { what: string }) {
  return (
    <EmptyState
      icon={<Music />}
      title={`This ${what} is not in Music`}
      action={
        <div className="row gap-8" style={{ justifyContent: 'center' }}>
          <Button onClick={() => void refreshMusic()}>Look again</Button>
          <Button variant="ghost" onClick={() => navigate(MUSIC_PATH)}>
            Open Music
          </Button>
        </div>
      }
    >
      It may have been deleted, or your node has not heard of it yet.
    </EmptyState>
  );
}

const PublishedBy = ({
  name,
  source,
}: {
  name: string;
  source: Song['source'];
}) => (
  <p className="mu-hero-by">
    Published by <Link to={channelPath(name)}>{name}</Link> ·{' '}
    {SOURCE_NAMES[source]}
  </p>
);

const GenreLinks = ({ genres }: { genres: readonly MusicGenre[] }) =>
  genres.length > 0 && (
    <p className="mu-hero-genres">
      {genres.map((g) => (
        <Link key={g} to={genrePath(g)} className="chip">
          <GenreIcon genre={g} />
          {musicGenreName(g)}
        </Link>
      ))}
    </p>
  );

function ArtistPage({ artist: key }: { artist: string }) {
  const { lib, loading, failed, retry } = useMusic();
  const artist = lib.artists.find((a) => a.key === key);
  const songs = useMemo(() => songsOfArtist(lib, key), [lib, key]);
  const albums = useMemo(() => albumsOfArtist(lib, key), [lib, key]);
  if (failed) return <NotLoaded retry={retry} />;
  if (loading)
    return (
      <>
        <HeroWait />
        <SongsWait />
      </>
    );
  if (!artist) return <NotHere what="artist" />;
  return (
    <>
      <Hero
        cover={artist.cover}
        round
        title={artist.name}
        actions={<PlayAll songs={songs} />}
      >
        <p className="muted">
          {[
            songs.length && count(songs.length, 'song'),
            albums.length && count(albums.length, 'album'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </Hero>
      <AlbumShelf albums={albums} />
      {songs.length > 0 && (
        <>
          {albums.length > 0 && <SongsHead n={0} />}
          <SongList songs={songs} label={`Songs by ${artist.name}`} />
        </>
      )}
    </>
  );
}

function AlbumPage({
  name,
  identifier,
  track,
}: {
  name: string;
  identifier: string;
  track?: string;
}) {
  const { lib, loading, failed, retry } = useMusic();
  const key = `${name}/${identifier}`;
  // Also one the library leaves out: once it is read, those without a song that plays here are.
  const listed = useMusicLists((s) => s.qshare.find((a) => a.key === key));
  const reading = useMusicLists((s) => s.reading);
  const album = lib.albumsByKey.get(key) ?? listed;
  const hidden = useChannelHidden(name);
  const doc = useAlbumTracks(hidden ? null : album, true, true);
  const { data } = doc;
  const tracks = data?.tracks;
  const box = useRef<HTMLDivElement>(null);
  // The link was of one track: it is brought into view, once the new page stands at its top (Shell).
  const at =
    track && tracks ? tracks.findIndex((t) => t.identifier === track) : -1;
  useEffect(() => {
    const el = box.current;
    if (at < 0 || !el || cameBack()) return;
    const port = scrollerOf(el);
    const top =
      el.getBoundingClientRect().top -
      port.getBoundingClientRect().top +
      port.scrollTop +
      at * SONG_ROW;
    if (top + SONG_ROW > port.scrollTop + port.clientHeight - 80)
      port.scrollTo({ top: top - port.clientHeight / 2, behavior: 'instant' });
  }, [at]);
  if (hidden) return <HiddenHere name={name} />;
  if (failed) return <NotLoaded retry={retry} />;
  if (!album)
    return loading || reading ? (
      <>
        <HeroWait />
        <SongsWait />
      </>
    ) : (
      <NotHere what="album" />
    );
  const songs = tracks?.length || album.trackCount;
  return (
    <>
      <Hero
        cover={data?.cover}
        title={data?.title || album.title}
        actions={
          tracks &&
          tracks.length > 0 && (
            <>
              <PlayAll songs={tracks} />
              <Button
                size="sm"
                icon={<ListEnd />}
                onClick={() => addToQueue(tracks)}
              >
                Add to queue
              </Button>
            </>
          )
        }
      >
        {album.artist && (
          <Link to={artistPath(album.artist)} className="mu-hero-artist">
            {album.artist}
          </Link>
        )}
        <p className="muted">
          {[songs && count(songs, 'song'), album.length, album.year]
            .filter(Boolean)
            .map((x) => (
              <span key={x} className="mu-fact">
                {x}
              </span>
            ))}
          <span className="mu-fact">
            <Ago at={album.created} />
          </span>
        </p>
        <PublishedBy name={album.name} source="qshare" />
        <GenreLinks genres={album.genres} />
      </Hero>
      {data?.description && <About text={data.description} />}
      <div ref={box}>
        {doc.failed ? (
          <Banner
            tone="warning"
            action={
              <Button size="sm" onClick={doc.retry}>
                Try again
              </Button>
            }
          >
            Your node has not got the list of songs yet. It keeps trying.
          </Banner>
        ) : !tracks ? (
          <>
            <p className="faint mu-note" role="status">
              Getting the songs of this album…
            </p>
            <SongsWait n={Math.min(12, album.trackCount || 8)} />
          </>
        ) : tracks.length ? (
          <SongList
            songs={tracks}
            label={`Songs of ${album.title}`}
            inAlbum
            marked={at >= 0 ? tracks[at].key : undefined}
          />
        ) : (
          <EmptyState
            icon={<DiscAlbum />}
            title="Nothing in it can be played here"
          >
            {data?.others
              ? 'Its files are archives or other files that are not songs. Q-Share can download them.'
              : 'It has no songs any more.'}
          </EmptyState>
        )}
      </div>
    </>
  );
}

/** What the publisher wrote about an album: its first lines, the rest on a press. */
function About({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 220 || text.split('\n').length > 3;
  return (
    <div className="mu-about">
      <p className={all || !long ? undefined : 'mu-clamp'}>{text}</p>
      {long && (
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  );
}

function SongPage({ name, identifier }: { name: string; identifier: string }) {
  const { lib, loading, failed, retry } = useMusic();
  const reading = useMusicLists((s) => s.reading);
  const song = lib.byKey.get(`AUDIO/${name}/${identifier}`);
  const hidden = useChannelHidden(name);
  const key = song?.key;
  const artist = song?.artist;
  const more = useMemo(
    () =>
      artist
        ? songsOfArtist(lib, artistKey(artist)).filter((s) => s.key !== key)
        : lib.songs.filter((s) => s.name === name && s.key !== key),
    [lib, artist, key, name]
  );
  if (hidden) return <HiddenHere name={name} />;
  if (failed) return <NotLoaded retry={retry} />;
  if (!song) return loading || reading ? <HeroWait /> : <NotHere what="song" />;
  return (
    <>
      <Hero
        cover={song.cover}
        title={song.title}
        actions={<SongButtons song={song} more={more} />}
      >
        {song.artist ? (
          <Link to={artistPath(song.artist)} className="mu-hero-artist">
            {song.artist}
          </Link>
        ) : (
          <span className="mu-hero-artist">{artistLabel(song)}</span>
        )}
        <p className="muted">
          {song.album && <span className="mu-fact">{song.album}</span>}
          {song.size > 0 && <span className="mu-fact">{bytes(song.size)}</span>}
          <span className="mu-fact">
            <Ago at={song.created} />
          </span>
        </p>
        <PublishedBy name={song.name} source={song.source} />
        <GenreLinks genres={song.genres} />
      </Hero>
      {more.length > 0 && (
        <>
          <SongsHead
            n={more.length}
            title={`More ${song.artist ? 'by' : 'from'} ${song.artist ?? song.name}`}
          />
          <SongList songs={more} label="More songs" />
        </>
      )}
    </>
  );
}

/** Plays the song of the page, and after it the others under it. */
function SongButtons({ song, more }: { song: Song; more: readonly Song[] }) {
  const state = useSongState(song.key);
  const plays = state === 'playing' || state === 'getting';
  return (
    <>
      <Button
        variant="primary"
        size="sm"
        icon={
          plays ? <Pause fill="currentColor" /> : <Play fill="currentColor" />
        }
        onClick={() => playOrPause([song, ...more], 0)}
      >
        {plays ? 'Pause' : 'Play'}
      </Button>
      <LikeSong song={song} />
      <SongMenu song={song} playing={plays} />
    </>
  );
}
