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
  ListMusic,
  MicVocal,
  Music,
  Pause,
  Play,
  Search,
  Shuffle,
  SearchX,
  Sparkles,
  Trash2,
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
import { MusicSearch } from '../components/music/MusicSearch';
import { FindIn, HowMany, NothingHere } from '../components/music/FindIn';
import { useFindIn } from '../components/music/useFindIn';
import { MusicVideoRow } from '../components/music/MusicVideoRow';
import { SectionHead } from '../components/SectionHead';
import { ShelfRow } from '../components/ShelfRow';
import { OpenInSource, SourceLink } from '../components/SourceLink';
import { T } from '../components/T';
import {
  Banner,
  Button,
  EmptyState,
  IconButton,
  Skeleton,
} from '../components/ui';
import { bytes } from '../lib/format';
import { showChannel, useChannelHidden } from '../lib/hidden';
import { listed, phrase, t, tc, tn } from '../lib/i18n.ts';
import {
  albumsOfArtist,
  albumsOfGenre,
  albumPath,
  albumsWith,
  artistKey,
  artistLabel,
  artistOfTitle,
  artistPath,
  artistsWith,
  clearPlayed,
  forgetPlayed,
  genrePath,
  genresWith,
  MUSIC_PATH,
  musicGenreName,
  musicPageOf,
  musicPath,
  musicSearchPath,
  musicVideosPath,
  searchMusic,
  searchVideos,
  songsOfArtist,
  songsOfGenre,
  songsWith,
  SOURCE_NAMES,
  useAlbumTracks,
  useLikedSongs,
  useMusic,
  useMusicVideos,
  useVideoKinds,
  videoKeyOf,
  useRecentSongs,
  type Album,
  type Artist,
  type MusicData,
  type MusicFile,
  type MusicGenre,
  type MusicPage as Page,
  type MusicVideo,
  type Song,
} from '../lib/music';
import {
  addToQueue,
  playOrPause,
  playSongs,
  useSongState,
} from '../lib/music/player';
import { refreshMusic, useMusicLists } from '../lib/music/store';
import { useMusicPlaylists, useSession } from '../lib/queries';
import { cameBack, channelPath, goBack, Link, navigate } from '../lib/router';
import { scrollerOf } from '../lib/scroller';
import {
  songTarget,
  sourceTarget,
  type SourceTarget,
} from '../lib/sources/links';
import { confirmDialog, useSettings } from '../lib/store';
import { usePullRefresh } from '../lib/touchGestures';
import type { PlaylistCard as PlaylistCardData } from '../lib/types';
import { Sentinel } from './Feed';
import { PlaylistCard } from './Home';
import { MusicVideos } from './MusicVideos';

export function MusicPage({ path }: { path: string }) {
  const page = useMemo(() => musicPageOf(path), [path]);
  usePullRefresh(refreshMusic);
  // The kinds and words of the videos are one page: its field keeps the focus, its chips their place.
  return <Shown key={page?.page === 'videos' ? 'videos' : path} page={page} />;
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
      return <MusicVideos genre={page.genre} query={page.query} />;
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
          title={t('There is no such page in Music')}
          action={
            <Button onClick={() => navigate(MUSIC_PATH)}>
              {t('Open Music')}
            </Button>
          }
        />
      );
  }
}

// ---------------------------------------------------------------- parts of the pages

const songCount = (n: number): string => tn(n, '{n} song', '{n} songs');
const albumCount = (n: number): string => tn(n, '{n} album', '{n} albums');
const videoCount = (n: number): string => tn(n, '{n} video', '{n} videos');

/** The node did not give the lists, and none are kept from before. */
function NotLoaded({ retry }: { retry: () => void }) {
  return (
    <Banner
      tone="danger"
      action={
        <Button size="sm" onClick={retry}>
          {t('Try again')}
        </Button>
      }
    >
      {t('Music did not load. Your node may be busy or offline.')}
    </Banner>
  );
}

/** Rows on their way. */
function SongsWait({ n = 10 }: { n?: number }) {
  return (
    <div role="status" aria-label={t('Loading songs')}>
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
    <div className="mu-grid" role="status" aria-label={t('Loading')}>
      <CardsWait n={18} className={className} />
    </div>
  );
}

/** A list in its order, or mixed. */
export function PlayAll({ songs }: { songs: readonly Song[] }) {
  if (!songs.length) return null;
  return (
    <>
      <Button
        variant="primary"
        size="sm"
        icon={<Play fill="currentColor" />}
        onClick={() => playSongs(songs, { start: 0, shuffle: false })}
      >
        {tc('verb', 'Play')}
      </Button>
      {songs.length > 1 && (
        <Button
          size="sm"
          icon={<Shuffle />}
          onClick={() => playSongs(songs, { shuffle: true })}
        >
          {t('Shuffle')}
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
  title,
  to,
}: {
  albums: readonly Album[];
  title?: string;
  to?: string;
}) {
  if (!albums.length) return null;
  return (
    <ShelfRow
      title={title ?? t('Albums')}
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
      title={tc('musicians', 'Artists')}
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
function SongsHead({ n, title }: { n: number; title?: string }) {
  return (
    <div className="section-head mu-songs-head">
      <Music />
      <h2>{title ?? t('Songs')}</h2>
      <span className="faint">{n ? songCount(n) : ''}</span>
    </div>
  );
}

// ---------------------------------------------------------------- the first page, and the search

/** What was typed on a page when it was left: Back finds it there again. */
let left: { path: string; text: string } | null = null;
const leftText = (path: string): string | null => {
  // Opened anew, it has an empty field, also when Back comes to it later.
  if (!cameBack()) left = null;
  return left?.path === path ? left.text : null;
};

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
  const [text, setText] = useState(() => leftText(path) ?? query);
  const change = (typed: string) => {
    left = { path, text: typed };
    setText(typed);
  };
  const words = useDeferredValue(text.trim());
  const { songs, albums } = music.lib;
  return (
    <div className="music-page">
      <SectionHead
        icon={<Music />}
        title={t('Music')}
        sub={
          songs.length
            ? t('{songs} and {albums} from Ear-Bump, Q-Music and Q-Share', {
                songs: songCount(songs.length),
                albums: albumCount(albums.length),
              })
            : t('Songs from Ear-Bump, Q-Music and Q-Share')
        }
        back={Boolean(query)}
        actions={
          <MusicSearch
            text={text}
            onChange={change}
            onSubmit={(typed) => {
              const to = musicSearchPath(typed);
              if (to === path) return;
              // The words go to the page of the search: Back shows this one as it was before them.
              left = null;
              navigate(to);
            }}
            placeholder={t('Songs, artists, albums, videos')}
            label={t('Search in Music')}
          />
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
          {t('Shuffle all')}
        </Button>
        <Link to={musicPath('liked')} className="btn btn-sm">
          <Heart />
          {t('Liked songs')}
          {liked.songs.length > 0 && (
            <span className="faint">{liked.songs.length}</span>
          )}
        </Link>
        <Link to={musicPath('recent')} className="btn btn-sm">
          <History />
          {tc('songs', 'Recently played')}
        </Link>
      </div>
      <MusicVideoRow
        title={phrase('Music videos')}
        to={musicPath('videos')}
        videos={videos.videos}
        loading={videos.loading}
      />
      <Missing />
      {played.length > 0 && (
        <ShelfRow
          title={tc('songs', 'Recently played')}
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
          title={t('New songs')}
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
      <PlaylistShelf ready={!loading} />
      {lib.genres.length > 0 && (
        <ShelfRow
          title={t('Genres')}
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
          title={t('Albums')}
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
          title={tc('musicians', 'Artists')}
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
    </>
  );
}

const HOME_PLAYLISTS = 24;

/** The newest playlists of music, yours first. They are asked for once the songs are here. */
function PlaylistShelf({ ready }: { ready: boolean }) {
  const { data = [] } = useMusicPlaylists(ready);
  const session = useSession();
  const row = useMemo(() => {
    const mine = new Set(session?.names.map((n) => n.toLowerCase()));
    const isMine = (p: PlaylistCardData) => mine.has(p.name.toLowerCase());
    return [...data.filter(isMine), ...data.filter((p) => !isMine(p))].slice(
      0,
      HOME_PLAYLISTS
    );
  }, [data, session]);
  if (!row.length) return null;
  return (
    <ShelfRow
      title={t('Playlists')}
      icon={<ListMusic />}
      count={row.length}
      first={`${row[0].name}/${row[0].identifier}`}
    >
      {row.map((p) => (
        <div key={`${p.name}/${p.identifier}`} className="shelf-item">
          <PlaylistCard p={p} />
        </div>
      ))}
    </ShelfRow>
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
            {t('Try again')}
          </Button>
        }
      >
        {t('The music of {apps} did not load.', {
          apps: listed(never.map((s) => SOURCE_NAMES[s])),
        })}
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
  const { videos: all } = useMusicVideos();
  const kinds = useVideoKinds(all);
  const videos = useMemo(
    () => searchVideos(all, kinds, words),
    [all, kinds, words]
  );
  if (loading) return <SongsWait />;
  const everywhere = (
    <Button
      size="sm"
      icon={<Search />}
      onClick={() => navigate(`/search?q=${encodeURIComponent(words)}`)}
    >
      {t('Search all of Q-Tube')}
    </Button>
  );
  if (!songs.length && !albums.length && !artists.length && !videos.length)
    return (
      <EmptyState
        icon={<SearchX />}
        title={t('Nothing in Music for “{words}”', { words })}
        action={everywhere}
      >
        {t('Try fewer words, or only the artist’s name.')}
      </EmptyState>
    );
  return (
    <>
      <MusicVideoRow
        title={phrase('Music videos')}
        to={musicVideosPath(null, words)}
        videos={videos}
      />
      <ArtistShelf artists={artists.slice(0, HOME_ARTISTS)} />
      <AlbumShelf albums={albums.slice(0, 40)} />
      {songs.length > 0 && (
        <>
          <SongsHead n={songs.length} />
          <SongList songs={songs} label={t('Songs for “{words}”', { words })} />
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
  const find = useFindIn(musicPath('new'));
  const { words } = find;
  const songs = useMemo(() => songsWith(lib.songs, words), [lib, words]);
  return (
    <>
      <SectionHead
        icon={<Sparkles />}
        title={t('New songs')}
        sub={
          words ? (
            <HowMany n={songs.length} of={lib.songs.length} />
          ) : lib.songs.length ? (
            tn(
              lib.songs.length,
              '{n} song, the newest first',
              '{n} songs, the newest first'
            )
          ) : undefined
        }
        actions={
          <>
            <PlayAll songs={songs} />
            <FindIn
              find={find}
              of={lib.songs.length}
              placeholder={t('Search songs')}
              title={t('New songs')}
            />
          </>
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <SongsWait />
      ) : words && !songs.length ? (
        <NothingHere words={words} />
      ) : (
        <SongList songs={songs} label={t('New songs')} />
      )}
    </>
  );
}

function Genres() {
  const { lib, loading, failed, retry } = useMusic();
  const find = useFindIn(musicPath('genres'));
  const { words } = find;
  const genres = useMemo(() => genresWith(lib.genres, words), [lib, words]);
  return (
    <>
      <SectionHead
        icon={<LayoutGrid />}
        title={t('Genres')}
        sub={
          words ? (
            <HowMany n={genres.length} of={lib.genres.length} />
          ) : (
            t('Songs whose publisher named no genre are in all other lists')
          )
        }
        actions={
          <FindIn
            find={find}
            of={lib.genres.length}
            placeholder={t('Search genres')}
            title={t('Genres')}
          />
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : words && !loading && !genres.length ? (
        <NothingHere words={words} />
      ) : (
        <div className="mu-genres">
          {loading
            ? Array.from({ length: 18 }, (_, i) => (
                <span key={i} className="skeleton mu-genre" />
              ))
            : genres.map((g) => <GenreTile key={g.genre} {...g} />)}
        </div>
      )}
    </>
  );
}

function Albums() {
  const { lib, loading, failed, retry } = useMusic();
  const find = useFindIn(musicPath('albums'));
  const { words } = find;
  const albums = useMemo(() => albumsWith(lib.albums, words), [lib, words]);
  return (
    <>
      <SectionHead
        icon={<DiscAlbum />}
        title={t('Albums')}
        sub={
          words ? (
            <HowMany n={albums.length} of={lib.albums.length} />
          ) : lib.albums.length ? (
            tn(
              lib.albums.length,
              '{n} album from Q-Share, the newest first',
              '{n} albums from Q-Share, the newest first'
            )
          ) : undefined
        }
        actions={
          <FindIn
            find={find}
            of={lib.albums.length}
            placeholder={t('Search albums')}
            title={t('Albums')}
          />
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <GridWait />
      ) : words && !albums.length ? (
        <NothingHere words={words} />
      ) : (
        <Growing items={albums}>{albumCard}</Growing>
      )}
    </>
  );
}

function Artists() {
  const { lib, loading, failed, retry } = useMusic();
  const find = useFindIn(musicPath('artists'));
  const { words } = find;
  const artists = useMemo(() => artistsWith(lib.artists, words), [lib, words]);
  return (
    <>
      <SectionHead
        icon={<MicVocal />}
        title={tc('musicians', 'Artists')}
        sub={
          words ? (
            <HowMany n={artists.length} of={lib.artists.length} />
          ) : lib.artists.length ? (
            tn(
              lib.artists.length,
              '{n} artist, those with the most songs first',
              '{n} artists, those with the most songs first'
            )
          ) : undefined
        }
        actions={
          <FindIn
            find={find}
            of={lib.artists.length}
            placeholder={t('Search artists')}
            title={tc('musicians', 'Artists')}
          />
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <GridWait className="mu-artist" />
      ) : words && !artists.length ? (
        <NothingHere words={words} />
      ) : (
        <Growing items={artists} className="artists">
          {artistCard}
        </Growing>
      )}
    </>
  );
}

function Liked() {
  const music = useMusic();
  const { songs: all, ready } = useLikedSongs(music);
  const find = useFindIn(musicPath('liked'));
  const { words } = find;
  const songs = useMemo(() => songsWith(all, words), [all, words]);
  return (
    <>
      <SectionHead
        icon={<Heart />}
        title={t('Liked songs')}
        sub={
          words ? (
            <HowMany n={songs.length} of={all.length} />
          ) : (
            [
              all.length && songCount(all.length),
              tc('liked songs', 'Kept on this device'),
            ]
              .filter(Boolean)
              .join(' · ')
          )
        }
        actions={
          <>
            <PlayAll songs={songs} />
            <FindIn
              find={find}
              of={all.length}
              placeholder={t('Search songs')}
              title={t('Liked songs')}
            />
          </>
        }
      />
      {!ready ? (
        <SongsWait />
      ) : words && !songs.length ? (
        <NothingHere words={words} />
      ) : songs.length ? (
        <SongList songs={songs} label={t('Liked songs')} />
      ) : (
        <EmptyState
          icon={<Heart />}
          title={t('No liked songs yet')}
          action={
            <Button onClick={() => navigate(MUSIC_PATH)}>
              {t('Browse Music')}
            </Button>
          }
        >
          {t('Press the heart of a song and you find it here again.')}
        </EmptyState>
      )}
    </>
  );
}

const forget = (s: Song) => forgetPlayed(s.key);

function Recent() {
  const music = useMusic();
  const { songs: all, ready } = useRecentSongs(music);
  const find = useFindIn(musicPath('recent'));
  const { words } = find;
  const songs = useMemo(() => songsWith(all, words), [all, words]);
  const keeps = useSettings((s) => s.keepHistory);
  return (
    <>
      <SectionHead
        icon={<History />}
        title={tc('songs', 'Recently played')}
        sub={
          words ? (
            <HowMany n={songs.length} of={all.length} />
          ) : (
            tc('last played', 'The last 100 songs, kept on this device')
          )
        }
        actions={
          (all.length > 0 || find.text) && (
            <>
              <PlayAll songs={songs} />
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 />}
                onClick={async () => {
                  const r = await confirmDialog({
                    title: t('Clear the songs you played?'),
                    body: t('Only this list. Your liked songs stay.'),
                    confirmLabel: tc('a history', 'Clear'),
                    tone: 'danger',
                  });
                  if (r.ok) clearPlayed();
                }}
              >
                {tc('a history', 'Clear')}
              </Button>
              <FindIn
                find={find}
                of={all.length}
                placeholder={t('Search songs')}
                title={tc('songs', 'Recently played')}
              />
            </>
          )
        }
      />
      {!ready ? (
        <SongsWait />
      ) : words && !songs.length ? (
        <NothingHere words={words} />
      ) : songs.length ? (
        <SongList
          songs={songs}
          label={tc('songs', 'Recently played')}
          onRemove={forget}
          removeLabel={t('Remove from this list')}
        />
      ) : (
        <EmptyState
          icon={<History />}
          title={keeps ? t('Nothing played yet') : t('Watch history is off')}
          action={
            <Button onClick={() => navigate(keeps ? MUSIC_PATH : '/settings')}>
              {keeps ? t('Browse Music') : t('Open Settings')}
            </Button>
          }
        >
          {keeps
            ? t('Songs you play show here.')
            : tc(
                'watch history',
                'While it is off in Settings, the songs you play are not kept either.'
              )}
        </EmptyState>
      )}
    </>
  );
}

// ---------------------------------------------------------------- one genre, artist, album, song

/** What a genre or an artist has. */
interface Parts {
  songs: readonly Song[];
  albums: readonly Album[];
  videos: readonly MusicVideo[];
}
const howManyOf = (all: Parts): number =>
  all.songs.length + all.albums.length + all.videos.length;

/** What of it has the words. */
function useFound(
  all: Parts,
  kinds: ReturnType<typeof useVideoKinds>,
  words: string
): Parts {
  return useMemo(
    () =>
      words
        ? {
            songs: songsWith(all.songs, words),
            albums: albumsWith(all.albums, words),
            videos: searchVideos(all.videos, kinds, words),
          }
        : all,
    [all, kinds, words]
  );
}

function GenrePage({ genre }: { genre: MusicGenre }) {
  const { lib, loading, failed, retry } = useMusic();
  const { videos: known } = useMusicVideos();
  const kinds = useVideoKinds(known);
  const all = useMemo(
    () => ({
      songs: songsOfGenre(lib, genre),
      albums: albumsOfGenre(lib, genre),
      videos:
        // (Songs of another genre than these, and videos that do not say, have nothing in common.)
        genre === 'other' || !kinds
          ? []
          : known.filter(({ v }) => kinds.get(videoKeyOf(v))?.includes(genre)),
    }),
    [lib, known, kinds, genre]
  );
  const find = useFindIn(genrePath(genre));
  const { words } = find;
  const { songs, albums, videos } = useFound(all, kinds, words);
  const has = [
    songs.length && songCount(songs.length),
    albums.length && albumCount(albums.length),
    videos.length && videoCount(videos.length),
  ].filter(Boolean);
  return (
    <>
      <SectionHead
        icon={<GenreIcon genre={genre} />}
        title={musicGenreName(genre)}
        sub={<span role={words ? 'status' : undefined}>{has.join(' · ')}</span>}
        actions={
          <>
            <PlayAll songs={songs} />
            <FindIn
              find={find}
              of={howManyOf(all)}
              placeholder={t('Search this genre')}
              title={musicGenreName(genre)}
            />
          </>
        }
      />
      {failed ? (
        <NotLoaded retry={retry} />
      ) : loading ? (
        <SongsWait />
      ) : words && !has.length ? (
        <NothingHere words={words} />
      ) : !has.length ? (
        <EmptyState
          icon={<GenreIcon genre={genre} />}
          title={t('Nothing in {genre} yet', { genre: musicGenreName(genre) })}
          action={
            <Button onClick={() => navigate(musicPath('genres'))}>
              {t('All genres')}
            </Button>
          }
        />
      ) : (
        <>
          <MusicVideoRow
            title={phrase('Music videos')}
            to={musicVideosPath(genre, words)}
            videos={videos}
          />
          <AlbumShelf albums={albums} />
          {songs.length > 0 && (
            <>
              {albums.length + videos.length > 0 && <SongsHead n={0} />}
              <SongList
                songs={songs}
                label={t('{genre} songs', { genre: musicGenreName(genre) })}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

/** The top of the page of one artist, album, song or playlist: its picture and what is known of it. */
export function Hero({
  cover,
  picture,
  round,
  title,
  children,
  actions,
}: {
  cover: MusicFile | null | undefined;
  /** A playlist's own picture (a data: address), instead of a cover: drawn whole, whatever its shape. */
  picture?: string | null;
  round?: boolean;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  /** A picture that turned out to be none: the cover is there then. */
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className="mu-hero">
      <IconButton
        className="section-back"
        label={t('Back')}
        onClick={() => goBack()}
      >
        <ArrowLeft />
      </IconButton>
      {picture && picture !== broken ? (
        <span className="mu-hero-cover mu-hero-picture" aria-hidden="true">
          <img src={picture} alt="" draggable={false} />
          <img
            src={picture}
            alt=""
            draggable={false}
            onError={() => setBroken(picture)}
          />
        </span>
      ) : (
        <SongCover
          cover={cover}
          className={round ? 'mu-hero-cover round' : 'mu-hero-cover'}
        />
      )}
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
    <div className="mu-hero" role="status" aria-label={t('Loading')}>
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
      title={t('You hid {name}', { name })}
      action={
        <Button onClick={() => showChannel(name)}>{t('Show again')}</Button>
      }
    >
      {tc('a channel', 'Its music does not show while it is hidden.')}
    </EmptyState>
  );
}

/** A link to something that is in none of the lists (any more, or not yet): `title` says so. */
function NotHere({ title }: { title: string }) {
  return (
    <EmptyState
      icon={<Music />}
      title={title}
      action={
        <div className="row gap-8" style={{ justifyContent: 'center' }}>
          <Button onClick={() => void refreshMusic()}>
            {tc('search again', 'Look again')}
          </Button>
          <Button variant="ghost" onClick={() => navigate(MUSIC_PATH)}>
            {t('Open Music')}
          </Button>
        </div>
      }
    >
      {t('It may have been deleted, or your node has not heard of it yet.')}
    </EmptyState>
  );
}

const PublishedBy = ({
  name,
  source,
  to,
}: {
  name: string;
  source: Song['source'];
  /** Where it opens in the app it is from. */
  to: SourceTarget | null;
}) => (
  <p className="mu-hero-by">
    <T
      text="Published by <a>{name}</a>"
      tags={{ a: (x) => <Link to={channelPath(name)}>{x}</Link> }}
      vars={{ name }}
    />{' '}
    · <SourceLink to={to} name={SOURCE_NAMES[source]} />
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
  const { videos: known } = useMusicVideos();
  const kinds = useVideoKinds(known);
  const all = useMemo(
    () => ({
      songs: songsOfArtist(lib, key),
      albums: albumsOfArtist(lib, key),
      videos: known.filter(
        ({ v }) => (artistOfTitle(v.title, v.name) ?? artistKey(v.name)) === key
      ),
    }),
    [lib, known, key]
  );
  const find = useFindIn(artistPath(key));
  const { words } = find;
  const { songs, albums, videos } = useFound(all, kinds, words);
  if (failed) return <NotLoaded retry={retry} />;
  if (loading)
    return (
      <>
        <HeroWait />
        <SongsWait />
      </>
    );
  if (!artist) return <NotHere title={t('This artist is not in Music')} />;
  return (
    <>
      <Hero
        cover={artist.cover}
        round
        title={artist.name}
        actions={<PlayAll songs={songs} />}
      >
        <p className="muted" role={words ? 'status' : undefined}>
          {[
            songs.length && songCount(songs.length),
            albums.length && albumCount(albums.length),
            videos.length && videoCount(videos.length),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </Hero>
      <FindIn
        find={find}
        of={howManyOf(all)}
        placeholder={t('Search this artist')}
        title={artist.name}
      />
      {words && !howManyOf({ songs, albums, videos }) && (
        <NothingHere words={words} />
      )}
      <MusicVideoRow
        title={phrase('Music videos')}
        to={musicVideosPath(null, artist.name)}
        videos={videos}
      />
      <AlbumShelf albums={albums} />
      {songs.length > 0 && (
        <>
          {albums.length + videos.length > 0 && <SongsHead n={0} />}
          <SongList
            songs={songs}
            label={t('Songs by {artist}', { artist: artist.name })}
          />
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
  const known = useMusicLists((s) => s.qshare.find((a) => a.key === key));
  const reading = useMusicLists((s) => s.reading);
  const album = lib.albumsByKey.get(key) ?? known;
  const hidden = useChannelHidden(name);
  const doc = useAlbumTracks(hidden ? null : album, true, true);
  const { data } = doc;
  const all = data?.tracks;
  const find = useFindIn(albumPath({ name, identifier }));
  const { words } = find;
  const tracks = useMemo(() => all && songsWith(all, words), [all, words]);
  const box = useRef<HTMLDivElement>(null);
  // The link was of one track: it is brought into view, once the new page stands at its top (Shell).
  const at = track && all ? all.findIndex((x) => x.identifier === track) : -1;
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
      <NotHere title={t('This album is not in Music')} />
    );
  const songs = all?.length || album.trackCount;
  const share = sourceTarget({ source: 'qshare', name, identifier });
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
                {t('Add to queue')}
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
          {[songs && songCount(songs), album.length, album.year]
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
        <PublishedBy name={album.name} source="qshare" to={share} />
        <GenreLinks genres={album.genres} />
      </Hero>
      {data?.description && <About text={data.description} />}
      <FindIn
        find={find}
        of={all?.length ?? 0}
        placeholder={t('Search this album')}
        title={album.title}
      />
      <div ref={box}>
        {doc.failed ? (
          <Banner
            tone="warning"
            action={
              <Button size="sm" onClick={doc.retry}>
                {t('Try again')}
              </Button>
            }
          >
            {t('Your node has not got the list of songs yet. It keeps trying.')}
          </Banner>
        ) : !tracks ? (
          <>
            <p className="faint mu-note" role="status">
              {t('Getting the songs of this album…')}
            </p>
            <SongsWait n={Math.min(12, album.trackCount || 8)} />
          </>
        ) : tracks.length ? (
          <SongList
            songs={tracks}
            label={t('Songs of {album}', { album: album.title })}
            inAlbum
            marked={at >= 0 ? all?.[at].key : undefined}
          />
        ) : words ? (
          <NothingHere words={words} />
        ) : (
          <EmptyState
            icon={<DiscAlbum />}
            title={tc('an album', 'Nothing in it can be played here')}
            action={data?.others ? <OpenInSource to={share} /> : undefined}
          >
            {data?.others
              ? tc(
                  'an album',
                  'Its files are archives or other files that are not songs. Q-Share can download them.'
                )
              : tc('an album', 'It has no songs any more.')}
          </EmptyState>
        )}
      </div>
    </>
  );
}

/** What the publisher wrote about an album: its first lines, the rest on a press. */
export function About({ text }: { text: string }) {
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
          {all ? t('Show less') : t('Show more')}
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
  if (!song)
    return loading || reading ? (
      <HeroWait />
    ) : (
      <NotHere title={t('This song is not in Music')} />
    );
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
        <PublishedBy
          name={song.name}
          source={song.source}
          to={songTarget(song)}
        />
        <GenreLinks genres={song.genres} />
      </Hero>
      {more.length > 0 && (
        <>
          <SongsHead
            n={more.length}
            title={
              song.artist
                ? tc('songs', 'More by {artist}', { artist: song.artist })
                : tc('songs', 'More from {name}', { name: song.name })
            }
          />
          <SongList songs={more} label={t('More songs')} />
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
        {tc('verb', plays ? 'Pause' : 'Play')}
      </Button>
      <LikeSong song={song} />
      <SongMenu song={song} playing={plays} />
    </>
  );
}
