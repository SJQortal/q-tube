// Deep search results (the search page in Deep mode, loaded on demand): a filter bar, a status
// line, small sections for channels, playlists and people, then the videos, each with the reasons
// it was found ("in a comment", "cast: …"). The filters live in the URL: type, cat, genre, yf, yt,
// len, ch.
import clsx from 'clsx';
import { CircleStop, Film, ListVideo, RotateCcw, SlidersHorizontal, Star, TextSearch, Tv, User, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CategorySelect } from '../components/CategorySelect';
import { CommentCount } from '../components/CommentCount';
import { LikeCount } from '../components/LikeCount';
import { T } from '../components/T';
import { Avatar, Banner, Button, EmptyState, Spinner, useDebounced } from '../components/ui';
import { Thumb, useVisible, VideoGridSkeleton } from '../components/VideoCard';
import { genreName, genresFor, genreTags, MOVIES, SERIES, VIDEO_GENRES, type Filed } from '../lib/genres';
import { t, tc, tn } from '../lib/i18n.ts';
import { playlistCount } from '../lib/playlistSongs.ts';
import { DEFAULT_DEEP_FILTERS, deepFilterQuery, matchRanges, parseDeepFilters, useDeepSearch, type DeepFilters, type DeepLength, type DeepPersonHit, type DeepPlaylistHit, type DeepReason, type DeepResult, type DeepType, type DeepVideoHit } from '../lib/deepSearch';
import { timeAgo } from '../lib/format';
import { videoAttr } from '../lib/longPress';
import { useHold, useKeep } from '../lib/gone';
import { prefetchVideo, useCard } from '../lib/queries';
import { channelPath, Link, playlistPath, setQuery, useRoute, watchPath } from '../lib/router';
import { errorText } from '../lib/store';
import { usePullRefresh } from '../lib/touchGestures';
import { playlistTitleRef, screenPersonPath, screenTitlePath, type CreditRole } from '../lib/subscreen';
import { formatAverage, RATING_GOLD } from '../lib/subscreen/utils/ratingFormat';
import '../styles/deep-search.css';

const ROLE: Record<CreditRole, () => string> = {
  director: () => tc('film', 'director'),
  actor: () => tc('film', 'cast'),
  writer: () => tc('film', 'writer'),
  producer: () => tc('film', 'producer'),
  composer: () => tc('film', 'composer'),
  cinematographer: () => tc('film', 'cinematographer'),
  editor: () => tc('film', 'editor'),
};
const ROLE_TITLE: Record<CreditRole, () => string> = {
  director: () => tc('film', 'Director'),
  actor: () => tc('film', 'Actor'),
  writer: () => tc('film', 'Writer'),
  producer: () => tc('film', 'Producer'),
  composer: () => tc('film', 'Composer'),
  cinematographer: () => tc('film', 'Cinematographer'),
  editor: () => tc('film', 'Editor'),
};

/** Bold where the query words start words. */
function Marked({ text, words }: { text: string; words: string[] }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const [s, e] of matchRanges(text, words)) {
    if (s > at) out.push(text.slice(at, s));
    out.push(<b key={s}>{text.slice(s, e)}</b>);
    at = e;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

// ---------------------------------------------------------------- filters

const LENGTH_LABELS: Record<DeepType, Record<Exclude<DeepLength, 'any'>, () => string>> = {
  any: { short: () => tc('runtime', 'Short'), medium: () => tc('runtime', 'Medium'), long: () => tc('runtime', 'Long') },
  video: { short: () => t('Under 4 min'), medium: () => t('4–20 min'), long: () => t('Over 20 min') },
  movie: { short: () => t('Under 90 min'), medium: () => t('90–150 min'), long: () => t('Over 150 min') },
  series: { short: () => t('Up to 6 episodes'), medium: () => t('7–16 episodes'), long: () => t('17 episodes or more') },
};

function setFilters(f: DeepFilters) {
  setQuery(deepFilterQuery(f));
}

/**
 * A number or text field that sends its value when you leave it or press Enter. `parse` gives the
 * value to send, or null for one that cannot be used: the field then goes back to what is set.
 */
function CommitInput({ value, onCommit, parse, ...rest }: { value: string; onCommit: (v: string) => void; parse?: (v: string) => string | null } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue'>) {
  const [draft, setDraft] = useState(value);
  const [shown, setShown] = useState(value);
  // The address changed (this field, Clear filters, Back): show what is set now, in the same input, so it keeps the focus.
  if (shown !== value) {
    setShown(value);
    setDraft(value);
  }
  const commit = () => {
    const typed = draft.trim();
    const v = parse ? parse(typed) : typed;
    if (v === null || v === value) setDraft(value);
    else onCommit(v);
  };
  return (
    <input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        commit();
      }}
      {...rest}
    />
  );
}

/** A 4-digit year, '' for none, null for anything else. */
const parseYear = (v: string) => (v === '' || (/^\d{4}$/.test(v) && Number(v) >= 1000) ? v : null);
const toYear = (v: string) => (v ? Number(v) : null);

const VIDEO_CATEGORIES = VIDEO_GENRES.map((g) => g.id);
const ALL_CATEGORIES = [MOVIES, SERIES, ...VIDEO_CATEGORIES];

/** "Movies · Comedy, Romance", "News, Politics" */
function topicOf(v: Filed): string {
  const tags = genreTags(v).map((g) => g.name).join(', ');
  const page = v.category === MOVIES || v.category === SERIES ? genreName(v.category) : '';
  return [page, tags].filter(Boolean).join(' · ');
}

function FilterBar({ f }: { f: DeepFilters }) {
  const screen = f.type === 'movie' || f.type === 'series';
  const genres = screen ? genresFor(f.type === 'movie' ? 'movie' : 'series') : [];
  const set = [f.type !== 'any', f.category != null || f.genre != null, f.yearFrom != null || f.yearTo != null, f.length !== 'any', f.channel != null].filter(Boolean).length;
  // Phones only: the filters take three lines there, so they open with a button (the sheet hides it elsewhere).
  const [open, setOpen] = useState(set > 0);
  return (
    <>
      <Button size="sm" className="ds-filters-toggle" icon={<SlidersHorizontal />} aria-expanded={open} aria-controls="ds-filters" onClick={() => setOpen(!open)}>
        {set > 0 ? t('Filters ({n})', { n: set }) : t('Filters')}
      </Button>
      <div id="ds-filters" className={clsx('ds-filters', open && 'open')} role="group" aria-label={t('Deep search filters')}>
        <label className="ds-filter">
          <span>{tc('kind of title', 'Type')}</span>
          <select className="select" value={f.type} onChange={(e) => setFilters({ ...f, type: e.target.value as DeepType, category: null, genre: null })}>
            <option value="any">{t('Any type')}</option>
            <option value="video">{t('Videos')}</option>
            <option value="movie">{t('Movies')}</option>
            <option value="series">{t('TV Series')}</option>
          </select>
        </label>
        {!screen && (
          <label className="ds-filter">
            <span>{t('Category')}</span>
            <CategorySelect
              value={f.category}
              options={(f.type === 'video' ? VIDEO_CATEGORIES : ALL_CATEGORIES).map((id) => ({ id, name: genreName(id) }))}
              none={t('Any category')}
              onChange={(category) => setFilters({ ...f, category })}
            />
          </label>
        )}
        {screen && (
          <label className="ds-filter">
            <span>{t('Genre')}</span>
            <select className="select" value={f.genre ?? ''} onChange={(e) => setFilters({ ...f, genre: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{t('Any genre')}</option>
              {genres.map((g) => (
                <option key={g.id} value={g.id}>
                  {genreName(g.id)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="ds-filter ds-years">
          <span id="ds-year">{t('Year')}</span>
          <CommitInput className="input" inputMode="numeric" placeholder={tc('year', 'From')} aria-label={t('Year from')} value={f.yearFrom != null ? String(f.yearFrom) : ''} parse={parseYear} onCommit={(v) => setFilters({ ...f, yearFrom: toYear(v) })} />
          <span aria-hidden>–</span>
          <CommitInput className="input" inputMode="numeric" placeholder={tc('year', 'To')} aria-label={t('Year to')} value={f.yearTo != null ? String(f.yearTo) : ''} parse={parseYear} onCommit={(v) => setFilters({ ...f, yearTo: toYear(v) })} />
        </div>
        <label className="ds-filter">
          <span>{tc('runtime', 'Length')}</span>
          <select className="select" value={f.length} onChange={(e) => setFilters({ ...f, length: e.target.value as DeepLength })}>
            <option value="any">{t('Any length')}</option>
            {(['short', 'medium', 'long'] as const).map((l) => (
              <option key={l} value={l}>
                {LENGTH_LABELS[f.type][l]()}
              </option>
            ))}
          </select>
        </label>
        <label className="ds-filter ds-channel">
          <span>{t('Channel')}</span>
          <CommitInput className="input" placeholder={t('Any channel')} spellCheck={false} autoCapitalize="none" value={f.channel ?? ''} onCommit={(v) => setFilters({ ...f, channel: v || null })} />
        </label>
        {set > 0 && (
          <Button size="sm" variant="ghost" icon={<X />} onClick={() => setFilters(DEFAULT_DEEP_FILTERS)}>
            {t('Clear filters')}
          </Button>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- status

function Status({ result, running, error, cancel, retry }: { result: DeepResult | null; running: boolean; error: unknown; cancel: () => void; retry: () => void }) {
  // Shown only after a moment, so a cached answer does not flash it.
  const busy = useDebounced(running, 250) && running;
  const stopped = !running && !error && (!result || result.phase !== 'done');
  // With nothing found, the empty state says it (and offers to search again).
  const incomplete = !running && !error && !stopped && result?.partial && result.videos.length > 0;
  return (
    <div className="ds-status" role="status" aria-live="polite">
      {busy ? (
        <span className="ds-status-line">
          <Spinner /> {!result || result.phase === 'searching' ? t('Searching titles, descriptions, comments and cast…') : t('Reading the top results for more words…')}
          <Button size="sm" variant="ghost" icon={<CircleStop />} onClick={cancel}>
            {t('Cancel')}
          </Button>
        </span>
      ) : stopped ? (
        <span className="ds-status-line">
          {t('Search stopped.')}
          <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={retry}>
            {t('Search again')}
          </Button>
        </span>
      ) : null}
      {incomplete && (
        <span className="ds-status-line ds-warn">
          {t('Some sources were slow; results may be incomplete.')}
          <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={retry}>
            {t('Search again')}
          </Button>
        </span>
      )}
      {error ? (
        <Banner
          tone="danger"
          action={
            <Button size="sm" onClick={retry}>
              {t('Try again')}
            </Button>
          }
        >
          {errorText(error)}
        </Banner>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- sections

function Suggest({ result, f }: { result: DeepResult; f: DeepFilters }) {
  const s = result.suggest;
  if (!s) return null;
  return (
    <div className="ds-suggest">
      {s.genre && (
        <button type="button" className="chip" onClick={() => setFilters({ ...f, type: s.genre!.category === 1 ? 'movie' : 'series', category: null, genre: s.genre!.id })}>
          <Film aria-hidden /> {s.genre.category === 1 ? t('Only movies: {genre}', { genre: genreName(s.genre.id) }) : t('Only TV series: {genre}', { genre: genreName(s.genre.id) })}
        </button>
      )}
      {s.year && (
        <button type="button" className="chip" onClick={() => setFilters({ ...f, yearFrom: s.year!, yearTo: s.year! })}>
          {t('Only {year}', { year: String(s.year) })}
        </button>
      )}
    </div>
  );
}

function personLine(p: DeepPersonHit): string {
  const roles = p.roles.map((r) => ROLE_TITLE[r]()).join(', ');
  const titles = p.titles ? tn(p.titles, '{n} title', '{n} titles') : '';
  return [roles, titles].filter(Boolean).join(' · ') || t('Person');
}

function countOf({ grouped, atLeast, songs }: DeepPlaylistHit, n: number): string {
  if (grouped) return atLeast ? tn(n, '{n}+ episode', '{n}+ episodes') : tn(n, '{n} episode', '{n} episodes');
  return playlistCount(n, songs, atLeast);
}

function playlistLine(p: DeepPlaylistHit): string {
  // A grouped series has no channel of its own.
  return [p.grouped ? '' : p.name, p.count || p.songs ? countOf(p, p.count ?? 0) : '', topicOf(p)].filter(Boolean).join(' · ');
}

function Sections({ result }: { result: DeepResult }) {
  const { channels, playlists, people } = result;
  if (!channels.length && !playlists.length && !people.length) return null;
  return (
    <div className="ds-sections">
      {channels.length > 0 && (
        <section className="ds-section" aria-label={t('Channels')}>
          <h2>{t('Channels')}</h2>
          <div className="ds-strip">
            {channels.map((c) => (
              <Link key={c.name} to={channelPath(c.name)} className="ds-pill">
                <Avatar name={c.name} size={28} ring="tap" />
                <span className="truncate">
                  <Marked text={c.name} words={result.words} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {playlists.length > 0 && (
        <section className="ds-section" aria-label={t('Playlists')}>
          <h2>{t('Playlists')}</h2>
          <div className="ds-strip">
            {playlists.map((p) => (
              <Link key={`${p.name}/${p.identifier}`} to={p.grouped ? screenTitlePath(playlistTitleRef(p.name, p.identifier)) : playlistPath(p.name, p.identifier)} className="ds-pill ds-pill-wide">
                <span className="ds-pill-icon" aria-hidden>
                  {p.grouped ? <Tv /> : <ListVideo />}
                </span>
                <span className="ds-pill-text">
                  <b className="truncate">
                    <Marked text={p.title} words={result.words} />
                  </b>
                  <span className="truncate">{playlistLine(p)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {people.length > 0 && (
        <section className="ds-section" aria-label={t('People')}>
          <h2>{t('People')}</h2>
          <div className="ds-strip">
            {people.map((p) => (
              <Link key={p.displayName} to={screenPersonPath(p)} className="ds-pill ds-pill-wide">
                <span className="ds-pill-icon" aria-hidden>
                  <User />
                </span>
                <span className="ds-pill-text">
                  <b className="truncate">
                    <Marked text={p.displayName} words={result.words} />
                  </b>
                  <span className="truncate">{personLine(p)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- video rows

function Reason({ r, words }: { r: DeepReason; words: string[] }) {
  const by = (x: ReactNode) => <span className="ds-by">{x}</span>;
  switch (r.kind) {
    case 'title':
      return <span className="ds-chip">{r.phrase ? tc('where it was found', 'whole phrase in title') : tc('where it was found', 'in title')}</span>;
    case 'channel':
      return <span className="ds-chip">{tc('where it was found', 'channel')}</span>;
    case 'description':
      return (
        <span className="ds-chip ds-quote" title={r.full ? t('In the full description') : t('In the description')}>
          <T text="in description: “{quote}”" vars={{ quote: <Marked text={r.snippet} words={words} /> }} />
        </span>
      );
    case 'comment':
      return (
        <span className="ds-chip ds-quote">
          <T text="in a comment: “{quote}” <by>— {name}</by>" tags={{ by }} vars={{ quote: <Marked text={r.snippet} words={words} />, name: r.by }} />
        </span>
      );
    case 'cast':
      return (
        <span className="ds-chip ds-cast">
          <T
            text={r.character ? '{role}: <b>{person}</b> as {character}' : '{role}: <b>{person}</b>'}
            tags={{ b: (x) => <b>{x}</b> }}
            vars={{ role: ROLE[r.role](), person: r.person, character: r.character }}
          />
        </span>
      );
    case 'playlist':
      return (
        <span className="ds-chip">
          <T text="in playlist “{title}”" vars={{ title: <Marked text={r.title} words={words} /> }} />
        </span>
      );
    case 'superlike':
      return (
        <span className="ds-chip ds-quote">
          <T text="Super Like: “{quote}” <by>— {name}</by>" tags={{ by }} vars={{ quote: <Marked text={r.snippet} words={words} />, name: r.by }} />
        </span>
      );
    case 'tip':
      return (
        <span className="ds-chip ds-quote">
          <T text="tip: “{quote}” <by>— {name}</by>" tags={{ by }} vars={{ quote: <Marked text={r.snippet} words={words} />, name: r.by }} />
        </span>
      );
    case 'episode':
      return (
        <span className="ds-chip">
          {r.code ? t('{episode} of “{series}”', { episode: r.code, series: r.series }) : t('episode of “{series}”', { series: r.series })}
        </span>
      );
    case 'genre-year':
      return (
        <span className="ds-chip">
          {[r.genre != null ? genreName(r.genre) : null, r.year ? String(r.year) : null].filter(Boolean).join(' · ')}
        </span>
      );
    case 'slug':
      return <span className="ds-chip">{tc('where it was found', 'in the link')}</span>;
  }
}

const VideoRow = memo(function VideoRow({ hit, words }: { hit: DeepVideoHit; words: string[] }) {
  const [ref, visible] = useVisible<HTMLElement>();
  const v = hit.card;
  // A result found only by words this device kept (no row of it lately) asks whether its publisher
  // deleted it, and its picture waits for the answer (a moment at most).
  const held = useHold(v.name, v.metadataId, visible);
  const { data: card } = useCard(v.name, v.metadataId, visible, true);
  const title = card?.title || v.title;
  const duration = card?.duration ?? hit.meta.duration;
  const to = watchPath(v.name, v.metadataId);
  // Loaded ahead only when the mouse stays on the row, not for every row it crosses (as the video cards do).
  const hoverTimer = useRef(0);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  return (
    <article
      ref={ref}
      className="ds-row"
      data-video={videoAttr(v.name, v.metadataId)}
      onMouseEnter={() => {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = window.setTimeout(() => prefetchVideo(v.name, v.identifier), 160);
      }}
      onMouseLeave={() => clearTimeout(hoverTimer.current)}
    >
      <Link to={to} className="ds-thumb" tabIndex={-1} aria-hidden>
        <Thumb name={v.name} metadataId={v.metadataId} durationSec={duration} visible={visible && !held} extracts={card?.extracts} clip={card?.clip} />
      </Link>
      <div className="ds-body">
        <Link to={to} className="ds-title clamp-2" title={title}>
          <Marked text={title} words={words} />
        </Link>
        <div className="ds-sub">
          <Link to={channelPath(v.name)} className="truncate">
            {v.name}
          </Link>
          {v.created > 0 && (
            <span className="dot">
              {timeAgo(v.created)}
              <LikeCount v={v.size ? v : { name: v.name, metadataId: v.metadataId }} sep />
              <CommentCount v={{ name: v.name, metadataId: v.metadataId, created: v.size ? v.created : null }} sep />
            </span>
          )}
          {hit.meta.category != null && <span className="dot">{topicOf(hit.meta)}</span>}
          {hit.rating && hit.rating.count >= 1 && (
            <span className="dot ds-rating" title={tn(hit.rating.count, '{n} rating', '{n} ratings')}>
              <Star aria-hidden style={{ color: RATING_GOLD, fill: RATING_GOLD }} /> {formatAverage(hit.rating.average)}
            </span>
          )}
        </div>
        {hit.reasons.length > 0 && (
          <div className="ds-reasons" aria-label={t('Why this result')}>
            {hit.reasons.map((r, i) => (
              <Reason key={i} r={r} words={words} />
            ))}
          </div>
        )}
      </div>
    </article>
  );
});

// ---------------------------------------------------------------- the page

const STEP = 30;
/** How many rows each search showed (in memory), so Back shows the same rows at the same scroll spot. */
const shownFor = new Map<string, number>();

export default function DeepResults({ q }: { q: string }) {
  const { query } = useRoute();
  const key = query.toString();
  const filters = useMemo(() => parseDeepFilters(new URLSearchParams(key)), [key]);
  const { result, running, error, cancel, retry } = useDeepSearch(q, filters);
  // Pull to refresh: searches again; the spinner stays until that search has ended.
  const waiting = useRef<{ was: DeepResult | null; done: () => void } | null>(null);
  useEffect(() => {
    const w = waiting.current;
    if (!w || running || (result === w.was && !error)) return;
    waiting.current = null;
    w.done();
  }, [running, result, error]);
  usePullRefresh(
    () =>
      new Promise<void>((done) => {
        waiting.current = { was: result, done };
        retry();
      })
  );
  const keep = useKeep();
  const found = result?.videos;
  // A video found deleted while the results show leaves them.
  const videos = useMemo(() => (found ?? []).filter((h) => keep(h.card.name, h.card.metadataId)), [found, keep]);
  const listKey = `${q}|${key}`;
  return (
    <div className={clsx('ds', running && 'ds-running')}>
      <FilterBar f={filters} />
      <Status result={result} running={running} error={error} cancel={cancel} retry={retry} />
      <p className="ds-hint">{t('Full descriptions are searched for videos you have opened and the top results; comments are matched from the comments this device has read, for the videos found.')}</p>
      {result && <Suggest result={result} f={filters} />}
      {result && <Sections result={result} />}
      {!result && running ? (
        <VideoGridSkeleton count={6} />
      ) : videos.length ? (
        <VideoList key={listKey} listKey={listKey} videos={videos} words={result?.words ?? []} />
      ) : result?.phase !== 'done' || error ? null : result.partial ? (
        // Not "no videos": something did not answer, or comments are still being read.
        <EmptyState
          icon={<TextSearch />}
          title={t('Nothing found for “{q}” yet', { q })}
          action={
            <Button icon={<RotateCcw />} onClick={retry}>
              {t('Search again')}
            </Button>
          }
        >
          {t('Some sources were slow; results may be incomplete.')}
        </EmptyState>
      ) : (
        <EmptyState icon={<TextSearch />} title={t('No videos match “{q}”', { q })}>
          {JSON.stringify(filters) !== JSON.stringify(DEFAULT_DEEP_FILTERS) ? t('Try fewer or different words, or clear the filters.') : t('Try fewer or different words.')}
        </EmptyState>
      )}
    </div>
  );
}

function VideoList({ listKey, videos, words }: { listKey: string; videos: DeepVideoHit[]; words: string[] }) {
  const [shown, setShown] = useState(() => shownFor.get(listKey) ?? STEP);
  const more = () => {
    if (shownFor.size > 50) shownFor.clear();
    shownFor.set(listKey, shown + STEP);
    setShown(shown + STEP);
  };
  return (
    <>
      <h2 className="ds-count">
        {videos.length >= 200 ? tn(200, '{n}+ video', '{n}+ videos') : tn(videos.length, '{n} video', '{n} videos')}
      </h2>
      <div className="ds-list">
        {videos.slice(0, shown).map((h) => (
          <VideoRow key={`${h.card.name}/${h.card.metadataId}`} hit={h} words={words} />
        ))}
      </div>
      {videos.length > shown && (
        <div className="ds-more">
          <Button onClick={more}>{t('Show more')}</Button>
        </div>
      )}
    </>
  );
}
