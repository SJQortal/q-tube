// /channel/<name>/genres: your titles from before genres stood alone (lib/genres.ts), to give many of
// them new ones in one go. Nothing is picked for you; what you picked stays on this device until it is
// published (lib/olderGenres/).
import { Search, Tags } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ForAll } from '../components/olderGenres/ForAll';
import { PublishBar } from '../components/olderGenres/PublishBar';
import { TitleRow } from '../components/olderGenres/TitleRow';
import { LoadError } from '../components/playlist/LoadError';
import { NameSwitch } from '../components/NameSwitch';
import {
  Banner,
  Button,
  EmptyState,
  Segmented,
  Skeleton,
} from '../components/ui';
import { HOST } from '../lib/core';
import { num } from '../lib/format';
import { shownGenre, type GenreKind } from '../lib/genres';
import { msg, t, tc, tn, tr } from '../lib/i18n.ts';
import { loadKept, setPicks } from '../lib/olderGenres/kept';
import {
  asPick,
  isAsked,
  isKindOfMusic,
  jobsOf,
  picksOf,
  wasTaken,
} from '../lib/olderGenres/picks';
import { endSeen, pageOpen, useGenreRun } from '../lib/olderGenres/run';
import { isWaiting, settle } from '../lib/olderGenres/settle';
import {
  isPlainMusic,
  needsPick,
  type OlderTitle,
} from '../lib/olderGenres/titles';
import { useOlderTitles } from '../lib/olderGenres/useOlderTitles';
import { useAccountKnown, useSession } from '../lib/queries';
import {
  cameBack,
  channelPath,
  Link,
  navigate,
  useIsShown,
} from '../lib/router';
import { norm, tokens } from '../lib/search';
import { signIn } from '../lib/service';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import { Sentinel } from './Feed';

const KINDS = ['movie', 'series', 'video'] as const;
const LABELS = {
  movie: msg('Movies'),
  series: msg('TV Series'),
  video: msg('Videos'),
};
/** In the search field, and its name: `all` for titles of every kind. */
const SEARCH = {
  movie: [msg('Search your movies…'), msg('Search your movies')],
  series: [msg('Search your series…'), msg('Search your series')],
  video: [msg('Search your videos…'), msg('Search your videos')],
  all: [msg('Search your titles…'), msg('Search your titles')],
};
const NOTHING_LEFT = {
  movie: msg('Nothing left to pick for your movies'),
  series: msg('Nothing left to pick for your series'),
  video: msg('Nothing left to pick for your videos'),
};

/**
 * The filters: what needs a pick, what had one clear genre already, music that does not say which kind,
 * or the name of an old genre in English ('' for none).
 */
const TODO = 'todo';
const CLEAR = 'clear';
const PLAIN_MUSIC = 'plain-music';
const ROWS = 40;

interface View {
  /** Null until one is chosen: the first there is something to do for. */
  kind: GenreKind | null;
  was: string;
  search: string;
  rows: number;
  /** Just these titles, of every kind, and what they are (shown with tr): "Show them" was pressed. */
  only: { ids: ReadonlySet<string>; what: string } | null;
}
const START: View = {
  kind: null,
  was: TODO,
  search: '',
  rows: ROWS,
  only: null,
};
/** How each channel's page was left, for Back. */
const views = new Map<string, View>();

const inFilter = (t: OlderTitle, was: string): boolean =>
  was === PLAIN_MUSIC
    ? isPlainMusic(t)
    : was === CLEAR
      ? !needsPick(t)
      : needsPick(t) && (was === TODO || t.old === was);

/** The old genres among titles, the most frequent first, and those without one last. */
function oldGenres(titles: readonly OlderTitle[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const t of titles)
    if (needsPick(t)) counts.set(t.old, (counts.get(t.old) ?? 0) + 1);
  return [...counts].sort(
    ([a, m], [b, n]) =>
      Number(!a) - Number(!b) || n - m || a.localeCompare(b, 'en')
  );
}

function Waiting() {
  return (
    <div className="card flush og-list" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="og-row">
          <Skeleton className="og-pic" h="auto" />
          <div className="og-about">
            <Skeleton w="60%" h={15} />
            <Skeleton w="40%" h={12} style={{ marginTop: 8 }} />
          </div>
          <Skeleton className="og-wait" w="70%" h={32} r={99} />
        </div>
      ))}
    </div>
  );
}

function OwnTitles({ name }: { name: string }) {
  const { listings, shows, kept, titles, unknown } = useOlderTitles(name);
  usePullRefresh(() => refetchShown('older-genres'));
  const shown = useIsShown();
  useEffect(() => {
    if (!shown) return;
    void loadKept(name).then(() => settle(name, true));
    return pageOpen(name);
  }, [shown, name]);
  // Hub may still be at what it was asked for before this page was closed.
  const waiting = Boolean(kept && isWaiting(kept));
  useEffect(() => {
    if (!shown || !waiting) return;
    const timer = setInterval(() => void settle(name), 20_000);
    return () => clearInterval(timer);
  }, [shown, waiting, name]);
  const run = useGenreRun((s) => (s.run?.name === name ? s.run : null));

  const [view, setView] = useState<View>(
    () => (cameBack() && views.get(name)) || START
  );
  useEffect(() => {
    views.set(name, view);
  }, [name, view]);
  const show = (part: Partial<View>) =>
    setView((now) => ({ ...now, rows: ROWS, ...part }));

  const pick = useCallback(
    (t: OlderTitle, genres: readonly number[]) => {
      endSeen();
      void setPicks(name, { [t.id]: asPick(t, genres) });
    },
    [name]
  );

  if (listings.isError && !listings.data)
    return (
      <LoadError
        what={t('Your titles could not be loaded.')}
        error={listings.error}
        busy={listings.isFetching}
        retry={() => void listings.refetch()}
      />
    );
  // Which series there are is known only once their playlists are read.
  const readingShows = shows.isLoading;
  const unread = shows.data?.unread ?? 0;
  if (!titles || !kept || !listings.data) return <Waiting />;
  const count = (k: GenreKind) => titles[k].filter(needsPick).length;
  if (!view.kind && !count('movie') && readingShows) return <Waiting />;

  const all = KINDS.flatMap((k) => titles[k]);
  const kind =
    view.kind ??
    KINDS.find(count) ??
    // There may be more series than could be read: that tab says so.
    (shows.isError || unread
      ? 'series'
      : (KINDS.find((k) => titles[k].length) ?? 'movie'));
  const taken = all.filter((t) => wasTaken(t, kept));
  // What did not go through the last time comes last, so it never holds up the others.
  const failed = (id: string) => Boolean(run?.end && run.problems[id]);
  const running = Boolean(run?.step);
  const asked = running ? [] : all.filter((t) => isAsked(t, kept));
  const picked = jobsOf(all, kept);
  const jobs = [
    ...picked.filter((job) => !failed(job.title.id)),
    ...picked.filter((job) => failed(job.title.id)),
  ];
  const showOnly = (list: readonly OlderTitle[], what: string) =>
    show({ only: { ids: new Set(list.map((t) => t.id)), what }, search: '' });

  const only = all.some((t) => view.only?.ids.has(t.id)) ? view.only : null;
  const old = oldGenres(titles[kind]);
  const todo = count(kind);
  const clear = titles[kind].length - todo;
  const music = titles[kind].filter(isPlainMusic).length;
  // The last title of an old genre may have got its new ones.
  const still =
    view.was === PLAIN_MUSIC
      ? music > 0
      : view.was === CLEAR
        ? clear > 0
        : old.some(([o]) => o === view.was);
  const was = still ? view.was : TODO;
  const byMusic = !only && was === PLAIN_MUSIC;
  const words = tokens(view.search);
  const listed = only
    ? all.filter((t) => only.ids.has(t.id))
    : titles[kind].filter((t) => inFilter(t, was));
  const list = words.length
    ? listed.filter((t) => words.every((w) => norm(t.title).includes(w)))
    : listed;
  const byCategory = kind === 'video';
  const chip = (value: string, label: string, n: number) => (
    <button
      key={value}
      type="button"
      className="chip"
      aria-pressed={was === value}
      onClick={() => show({ kind, was: value })}
    >
      {label} <span className="og-count">{num(n)}</span>
    </button>
  );
  const bar = (
    <PublishBar
      name={name}
      jobs={jobs}
      asked={asked.length}
      showing={only !== null}
      onShow={() =>
        showOnly(
          jobs.map((job) => job.title),
          msg('Only what you picked')
        )
      }
    />
  );
  if (!all.length && !readingShows && !shows.isError && !unread && !unknown)
    return (
      <>
        <EmptyState icon={<Tags />} title={t('Every title has its own genres')}>
          {t('There is nothing left to pick for {name}.', { name })}
        </EmptyState>
        {bar}
      </>
    );

  const toRead = !only && kind === 'series' && !shows.data;
  return (
    <>
      {taken.length > 0 && (
        <Banner
          tone="danger"
          action={
            <Button
              size="sm"
              onClick={() =>
                showOnly(taken, msg('Only what does not open now'))
              }
            >
              {taken.length === 1
                ? tc('a title', 'Show it')
                : tc('titles', 'Show them')}
            </Button>
          }
        >
          {tn(
            taken.length,
            'One title does not open now: the Stop in {host} deleted what was already sent. Publish it again, for a new fee.',
            '{n} titles do not open now: the Stop in {host} deleted what was already sent. Publish them again, for a new fee.',
            { host: HOST }
          )}
        </Banner>
      )}
      <div className="toolbar">
        <Segmented<GenreKind | ''>
          value={only ? '' : kind}
          onChange={(k) => k && show({ kind: k, was: TODO, only: null })}
          options={KINDS.map((k) => ({
            value: k,
            label: (
              <>
                {tr(LABELS[k])}{' '}
                <span className="og-count">
                  {k !== 'series' || shows.data
                    ? num(count(k))
                    : readingShows
                      ? '…'
                      : '?'}
                </span>
              </>
            ),
          }))}
        />
        <span className="grow" />
        <div className="input-wrap">
          <Search />
          <input
            className="input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder={tr(SEARCH[only ? 'all' : kind][0])}
            aria-label={tr(SEARCH[only ? 'all' : kind][1])}
            value={view.search}
            onChange={(e) => show({ kind, search: e.target.value })}
          />
        </div>
      </div>
      {only ? (
        <div className="og-only">
          <span>{tr(only.what)}</span>
          <Button size="sm" onClick={() => show({ only: null })}>
            {t('Show all titles')}
          </Button>
        </div>
      ) : (
        titles[kind].length > 0 && (
          <div
            className="chips og-old"
            role="group"
            aria-label={byCategory ? t('Old category') : t('Old genre')}
          >
            {chip(TODO, tc('titles', 'All'), todo)}
            {old.map(([o, n]) =>
              chip(
                o,
                o
                  ? shownGenre(o)
                  : byCategory
                    ? t('No category')
                    : t('No genre'),
                n
              )
            )}
            {clear > 0 &&
              chip(
                CLEAR,
                byCategory ? t('One category already') : t('One genre already'),
                clear
              )}
            {music > 0 && chip(PLAIN_MUSIC, t('Kind of music'), music)}
          </div>
        )
      )}
      {unread > 0 && !only && kind === 'series' && (
        <Banner
          tone="info"
          action={
            <Button
              size="sm"
              loading={shows.isFetching}
              onClick={() => void shows.refetch()}
            >
              {t('Try again')}
            </Button>
          }
        >
          {tn(
            unread,
            'One of your playlists could not be read, so series without a playlist are not listed.',
            '{n} of your playlists could not be read, so series without a playlist are not listed.'
          )}
        </Banner>
      )}
      {toRead && shows.isError ? (
        <LoadError
          what={t('Your series could not be loaded.')}
          error={shows.error}
          busy={shows.isFetching}
          retry={() => void shows.refetch()}
        />
      ) : toRead ? (
        <Waiting />
      ) : list.length ? (
        <div className="card flush og-list">
          {list.length > 1 && !only && (
            <ForAll
              key={`${kind}/${was}/${words.join(' ')}`}
              name={name}
              kind={byMusic ? 'music' : kind}
              titles={list}
              kept={kept}
              busy={running}
              likely={list.find((t) => t.old === was)?.halves ?? []}
              hint={
                was === CLEAR
                  ? byCategory
                    ? t('Added to the category each has')
                    : t('Added to the genre each has')
                  : byMusic && !words.length
                    ? t('Narrow the list with a search first')
                    : was === TODO && !words.length && old.length > 1
                      ? byCategory
                        ? t(
                            'Narrow the list first: by old category, or with a search'
                          )
                        : t(
                            'Narrow the list first: by old genre, or with a search'
                          )
                      : undefined
              }
            />
          )}
          <ul>
            {list.slice(0, view.rows).map((t) => (
              <TitleRow
                key={t.id}
                name={name}
                title={t}
                music={
                  byMusic ||
                  (only !== null && picksOf(t, kept).some(isKindOfMusic))
                }
                picks={picksOf(t, kept)}
                taken={wasTaken(t, kept)}
                asked={asked.includes(t)}
                problem={run?.problems[t.id]}
                disabled={
                  asked.includes(t) || Boolean(running && run?.ids.has(t.id))
                }
                onPick={pick}
              />
            ))}
          </ul>
          <Sentinel
            active={view.rows < list.length}
            onVisible={() => show({ rows: view.rows + ROWS })}
          />
        </div>
      ) : words.length ? (
        <EmptyState
          icon={<Search />}
          title={t('No title here has “{words}”', {
            words: view.search.trim(),
          })}
        >
          {only || was !== TODO || clear > 0
            ? t('Only the titles of this list are searched.')
            : undefined}
        </EmptyState>
      ) : (
        <EmptyState
          icon={<Tags />}
          title={tr(NOTHING_LEFT[kind])}
          action={
            clear > 0 && (
              <Button onClick={() => show({ kind, was: CLEAR })}>
                {clear === 1
                  ? tc('a title', 'Show it')
                  : tc('titles', 'Show them')}
              </Button>
            )
          }
        >
          {clear > 0 &&
            (byCategory
              ? tn(
                  clear,
                  'One has one category from before that still fits. You can add more to it.',
                  '{n} have one category from before that still fits. You can add more to them.'
                )
              : tn(
                  clear,
                  'One has one genre from before that still fits. You can add more to it.',
                  '{n} have one genre from before that still fits. You can add more to them.'
                ))}
        </EmptyState>
      )}
      {unknown > 0 && !only && (
        <p className="og-unknown">
          {tn(
            unknown,
            'One more title is not listed: your node has no details of it now.',
            '{n} more titles are not listed: your node has no details of them now.'
          )}
        </p>
      )}
      {bar}
    </>
  );
}

export function OlderGenresPage({ name }: { name: string }) {
  const session = useSession();
  const known = useAccountKnown();
  const own = session?.names.find(
    (n) => n.toLowerCase() === name.toLowerCase()
  );
  return (
    <div className="older-genres">
      <div className="page-head og-head">
        <div className="titles">
          <h1>{t('Genres of your older titles')}</h1>
          <p>
            {t(
              'Every genre stands alone now, and a title can have up to 4. Pick what fits. Until you do, a title shows under both halves of its old genre. A music video can say which kind of music it is.'
            )}
          </p>
        </div>
        {session && own && (
          <NameSwitch
            value={own}
            names={session.names}
            primary={session.primaryName}
            heading={tc('one of your names', 'Titles of')}
            footnote={t('Each of your names has titles of its own.')}
            onChange={(n) => navigate(channelPath(n, 'genres'))}
          />
        )}
      </div>
      {own ? (
        <OwnTitles key={own} name={own} />
      ) : !known || session?.namesUnread ? (
        <Waiting />
      ) : session ? (
        <EmptyState
          icon={<Tags />}
          title={t('This is not your channel')}
          action={
            <Link to={channelPath(name)} className="btn">
              {t('Open {name}', { name })}
            </Link>
          }
        >
          {t('Only its owner can change the genres of its titles.')}
        </EmptyState>
      ) : (
        <EmptyState
          icon={<Tags />}
          title={t('Sign in to see your titles')}
          action={
            <Button variant="primary" onClick={() => void signIn()}>
              {t('Sign in')}
            </Button>
          }
        >
          {t('The page lists the older titles of your own names.')}
        </EmptyState>
      )}
    </div>
  );
}
