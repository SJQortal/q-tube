// The full pages of Home's rows; each row's title opens its page. Revs (all of the week's Revs
// that are ready to watch), Trending, the main feed (For you, Latest or a category), Continue
// watching, Continue listening and Super Likes. Subscriptions (also the main feed's Subs) and Watch later open their
// own pages (Home.tsx, Library.tsx).
import {
  Clapperboard,
  EyeOff,
  Clock,
  Flame,
  Headphones,
  Heart,
  History,
  Info,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { ListeningCards } from '../components/ContinueListening';
import { useListening } from '../components/useListening';
import { SectionHead } from '../components/SectionHead';
import { RevGrid, RevGridWait } from '../components/rev/RevGrid';
import {
  SuperlikeCard,
  SuperlikeExplain,
  SuperlikeSkeletons,
} from '../components/SuperlikeStrip';
import {
  Banner,
  Button,
  EmptyState,
  IconButton,
  Spinner,
} from '../components/ui';
import { VideoCard, VideoGridSkeleton } from '../components/VideoCard';
import { superlikeSummary } from '../lib/format';
import { removeFromContinue, useDismissed } from '../lib/continueDismissed';
import { isListened } from '../lib/continueListening.ts';
import { useChecked } from '../lib/gone';
import { useHiddenKeys } from '../lib/hidden';
import { dropHidden } from '../lib/hiddenNames.ts';
import {
  continueItems,
  feedCategories,
  feedTitle,
  isFeedMode,
  savedMode,
  type FeedMode,
} from '../lib/homeSections';
import { msg, t, tc, tr } from '../lib/i18n.ts';
import {
  useFeedNames,
  useHistory,
  useSession,
  useSuperlikeGroups,
  useSuperlikePages,
  useTrending,
} from '../lib/queries';
import { watchKey } from '../lib/watched.ts';
import {
  openQuickRev,
  openRevFeed,
  orderRevs,
  refreshRevs,
  revPostedHere,
  useQuickRev,
  useRecentRevs,
  useRevViewer,
  useRevs,
  type Rev,
} from '../lib/rev';
import {
  forgetRevFailures,
  isRevReady,
  onRevReady,
  revReadyState,
  revReadyVersion,
  wantRevs,
} from '../lib/revReady';
import { gridRows, orderPeople } from '../lib/revGrid.ts';
import { growStories } from '../lib/revStories.ts';
import { pickRevs } from '../lib/revWindow';
import { navigate, useIsShown } from '../lib/router';
import { errorText } from '../lib/store';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import { NoVideosIn } from '../components/NoVideosIn';
import { FeedGrid, ForYouGrid, Sentinel, SubsFeed } from './Feed';

/** "Loading more…" or "the end" under a long list. */
function ListEnd({ busy, end }: { busy: ReactNode | null; end: ReactNode }) {
  return (
    <div
      className="row mt-24"
      style={{ justifyContent: 'center', minHeight: 40 }}
    >
      {busy ? (
        <span className="row faint" role="status">
          <Spinner /> {busy}
        </span>
      ) : end ? (
        <span className="faint">{end}</span>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Revs

/** Places in the window at first, and added each time its end comes near. */
const REV_PAGE = 24;
/** Slow Revs that go on beside the others before they hold their place (as on Home). */
const REV_LOOKAHEAD = 8;
/** The first Revs come in together: the page waits up to this long for them (as on Home). */
const REV_HOLD_MS = 2500;

/** Ready to watch, or posted from here (which shows at once). */
const isShown = (r: Rev) =>
  revPostedHere(r.identifier) || isRevReady(r.identifier);
const oldestFirst = (revs: Rev[]) => orderRevs(revs, 'oldest');

/**
 * All of the week's Revs that are ready to watch, on a grid with a row for each person: your own
 * first, then those with something you have not watched, of these the ones you subscribe to. As on
 * Home, the Revs are made ready in the background in the list's order (the first REV_PAGE, then more
 * as the end of the grid comes near) and each joins once it is ready. Picking one plays it and goes
 * on along the grid. Channels hidden with "Hide this channel" leave no Revs here either
 * (useRecentRevs leaves them out).
 */
export function RevsPage() {
  const { revs: all, loaded, error } = useRecentRevs();
  const listed = useRevs((s) => s.revs.length);
  const session = useSession();
  const { names: subscribed } = useFeedNames();
  const canPost = Boolean(session?.names.length);
  // Any Rev turning ready, slow or failed draws the page again.
  useSyncExternalStore(onRevReady, revReadyVersion);
  // Kept under a video (phones), or covered by a Rev or the composer: it asks the node for
  // nothing until it shows again (as the row on Home).
  const onScreen = useIsShown();
  const viewerOpen = useRevViewer((s) => s.open);
  const composing = useQuickRev((s) => s.open);
  const asking = onScreen && !viewerOpen && !composing;
  const [limit, setLimit] = useState(REV_PAGE);
  const [holding, setHolding] = useState(() => !all.some(isShown));
  const hasList = all.length > 0;
  useEffect(() => {
    if (!hasList || !holding) return;
    const timer = window.setTimeout(() => setHolding(false), REV_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [hasList, holding]);

  const { shown, wanted, pending, rest } = pickRevs(all, {
    stateOf: revReadyState,
    isShown,
    need: limit,
    lookahead: REV_LOOKAHEAD,
  });
  if (holding && hasList && !pending) setHolding(false);
  const waiting = holding && pending > 0;
  const wantedIds = wanted.map((r) => r.identifier).join();
  useEffect(() => {
    const ids = new Set(wantedIds.split(','));
    wantRevs('page', asking ? all.filter((r) => ids.has(r.identifier)) : []);
  }, [wantedIds, all, asking]);
  // Off this page, the checks under way are called off (what they fetched stays on the node).
  useEffect(() => () => wantRevs('page', []), []);
  // What was watched as the page opened (or was refreshed): people keep their places as you watch.
  const [seen, setSeen] = useState(() => useRevs.getState().seen);
  // Revs that could not be fetched are tried again.
  usePullRefresh(() => {
    forgetRevFailures();
    setSeen(useRevs.getState().seen);
    return refreshRevs(true);
  });
  const shownIds = shown.map((r) => r.identifier).join();
  const rows = useMemo(() => {
    const ids = new Set(shownIds.split(','));
    const people = growStories(
      [],
      [{ key: 'week', revs: all.filter((r) => ids.has(r.identifier)) }],
      oldestFirst,
      Infinity
    );
    const lower = (names: readonly string[] | undefined) =>
      new Set(names?.map((n) => n.toLowerCase()));
    return gridRows(
      orderPeople(people, (id) => Boolean(seen[id]), lower(subscribed)),
      lower(session?.names),
      oldestFirst
    );
  }, [all, shownIds, seen, subscribed, session]);
  const playable = rows.flatMap((row) => row.revs);

  const [retrying, setRetrying] = useState(false);
  const retry = () => {
    forgetRevFailures();
    setRetrying(true);
    void refreshRevs(true).finally(() => setRetrying(false));
  };
  const quickRev = canPost ? (
    <Button size="sm" icon={<Plus />} onClick={() => openQuickRev()}>
      {t('Quick Rev')}
    </Button>
  ) : null;

  let body: ReactNode;
  if (!hasList && !loaded) body = <RevGridWait />;
  else if (!hasList && error)
    // The week's Revs could not be read: not the same as no Revs this week.
    body = (
      <Banner
        tone="danger"
        action={
          <Button size="sm" loading={retrying} onClick={retry}>
            {t('Try again')}
          </Button>
        }
      >
        {errorText(error)}
      </Banner>
    );
  else if (!hasList && listed > 0)
    body = (
      <EmptyState
        icon={<EyeOff />}
        title={t('This week’s Revs are from channels you hid')}
        action={
          <Button size="sm" onClick={() => navigate('/settings?show=hidden')}>
            {t('Hidden channels')}
          </Button>
        }
      >
        {t('Show a channel again and its Revs are back.')}
      </EmptyState>
    );
  else if (!hasList)
    body = (
      <EmptyState
        icon={<Clapperboard />}
        title={t('No Revs this week')}
        action={quickRev}
      >
        {t('Short videos posted from Torq or Q-Tube show here for a week.')}
      </EmptyState>
    );
  else if (waiting) body = <RevGridWait />;
  else if (!shown.length && !wanted.length)
    body = (
      <EmptyState
        icon={<Clapperboard />}
        title={t('No Revs are ready to watch yet')}
        action={
          <Button loading={retrying} onClick={retry}>
            {t('Try again')}
          </Button>
        }
      >
        {t('Your node is still fetching them.')}
      </EmptyState>
    );
  else
    body = (
      <>
        {rows.length > 0 ? (
          <RevGrid
            rows={rows}
            onPick={(id) =>
              openRevFeed(
                playable,
                playable.findIndex((r) => r.identifier === id)
              )
            }
          />
        ) : (
          // None ready yet, some still being checked: still tiles, not an empty page.
          <RevGridWait />
        )}
        <Sentinel
          active={pending === 0 && rest > 0}
          onVisible={() => setLimit((n) => n + REV_PAGE)}
        />
        <ListEnd
          busy={
            wanted.length > 0
              ? shown.length
                ? t('Getting more Revs ready…')
                : t('Getting the Revs ready to watch…')
              : null
          }
          end={rest === 0 ? t('That’s all of this week’s Revs.') : null}
        />
      </>
    );

  return (
    <>
      <SectionHead
        icon={<Clapperboard />}
        title="Revs"
        sub={t('Short videos from Torq · this week')}
        actions={
          <>
            {playable.length > 0 && !waiting && (
              <Button
                size="sm"
                variant="primary"
                icon={<Play />}
                onClick={() => openRevFeed(playable, 0)}
              >
                {t('Play all')}
              </Button>
            )}
            {quickRev}
          </>
        }
      />
      {body}
    </>
  );
}

// ---------------------------------------------------------------- Trending

/**
 * The cards of a list made on this device that are asked about (deleted by their publishers
 * since?) before the page shows them; the others ask as they come near the screen.
 */
const FIRST_SCREEN = 12;

/** Videos people engaged with most this week, all of them (Home shows the first 12). */
export function TrendingPage() {
  const { items, loading: reading, error, fetching } = useTrending(true, 100, true);
  // The week is kept on this device: its first screenful is asked about first (deleted since?).
  const checked = useChecked(reading ? undefined : items, FIRST_SCREEN);
  const loading = reading || (items.length > 0 && !checked);
  const refresh = () =>
    refetchShown('recent-videos', 'engagement', 'recent-superlikes');
  usePullRefresh(refresh);
  return (
    <>
      <SectionHead
        icon={<Flame />}
        title={t('Trending')}
        sub={t('What people liked, commented on and Super Liked this week')}
      />
      {loading ? (
        <VideoGridSkeleton />
      ) : error ? (
        // The week's videos could not be read: not the same as nothing trending.
        <Banner
          tone="danger"
          action={
            <Button
              size="sm"
              loading={fetching}
              onClick={() => void refresh().catch(() => {})}
            >
              {t('Try again')}
            </Button>
          }
        >
          {errorText(error)}
        </Banner>
      ) : !items.length ? (
        <EmptyState icon={<Flame />} title={t('Nothing is trending this week')}>
          {t('Videos people like, comment on and Super Like show here.')}
        </EmptyState>
      ) : (
        <div className="video-grid">
          {items.map((v, i) => (
            <VideoCard
              key={`${v.name}/${v.identifier}`}
              v={v}
              delay={i % 24}
              check
            />
          ))}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the main feed

const FEED_SUB: Record<FeedMode, string> = {
  foryou: msg('Picked for you from the newest videos'),
  subs: msg('Newest first, from the channels you subscribe to'),
  new: msg('Newest first'),
  mix: msg('The newest video of each channel'),
};

/**
 * Home's main feed on a page of its own (/feed/<mode>[/<category>]), endless as on Home. The
 * mode switch and the categories stay on Home: this is the list whose title was pressed.
 */
export function FeedPage({
  mode: rawMode,
  cat: rawCat,
}: {
  mode: string | null;
  cat: string | null;
}) {
  const mode: FeedMode = isFeedMode(rawMode) ? rawMode : savedMode();
  const cats = useMemo(() => feedCategories(rawCat), [rawCat]);
  const catKey = cats.join('-');
  const icon =
    mode === 'foryou' ? (
      <Sparkles />
    ) : mode === 'subs' ? (
      <Heart />
    ) : mode === 'new' ? (
      <Clock />
    ) : (
      <Shuffle />
    );
  return (
    <>
      <SectionHead
        icon={icon}
        title={feedTitle(mode, cats)}
        sub={tr(FEED_SUB[mode])}
      />
      {mode === 'foryou' ? (
        <ForYouGrid key={`f-${catKey}`} categories={cats} alone />
      ) : mode === 'subs' ? (
        <SubsFeed key={`s-${catKey}`} cats={cats} alone />
      ) : (
        <FeedGrid
          key={`l-${catKey}-${mode}`}
          q={{ categories: cats, mix: mode === 'mix' }}
          emptyTitle={t('No videos found')}
          empty={<NoVideosIn cats={cats} alone />}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------- Continue watching

/**
 * Every video you started and did not finish, with how far you got (not from channels you hid,
 * nor those you took off it). Podcasts have a page of their own (ListeningPage).
 */
export function ContinuePage() {
  const { data, isLoading: reading } = useHistory();
  const hide = useHiddenKeys();
  const dismissed = useDismissed();
  const items = dropHidden(
    continueItems(data, dismissed),
    hide,
    (v) => v.name
  ).filter((v) => !isListened(v));
  const checked = useChecked(data ? items : undefined, FIRST_SCREEN);
  const isLoading = reading || (items.length > 0 && !checked);
  usePullRefresh(() => refetchShown('history'));
  return (
    <>
      <SectionHead
        icon={<History />}
        title={t('Continue watching')}
        sub={t(
          'Videos you started and did not finish. Kept on this device only.'
        )}
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate('/history')}
          >
            {tc('watched videos', 'History')}
          </Button>
        }
      />
      {isLoading ? (
        <VideoGridSkeleton />
      ) : !items.length ? (
        <EmptyState icon={<History />} title={t('Nothing to continue')}>
          {t(
            'Videos you stop partway through show here, so you can pick up where you left off.'
          )}
        </EmptyState>
      ) : (
        <div className="video-grid" data-continue>
          {items.map((v, i) => (
            <div key={`${v.name}/${v.identifier}`} className="removable">
              <VideoCard v={v} delay={i % 24} progress={v.progress} check />
              <IconButton
                label={t('Remove from Continue watching')}
                size="sm"
                className="remove-btn"
                onClick={() =>
                  removeFromContinue([watchKey(v.name, v.metadataId)], v.title)
                }
              >
                <X />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Every podcast you did not finish, and the songs you played last. */
export function ListeningPage() {
  const { items, ready, loading } = useListening(FIRST_SCREEN);
  usePullRefresh(() => refetchShown('history'));
  return (
    <>
      <SectionHead
        icon={<Headphones />}
        title={t('Continue listening')}
        sub={t(
          'Podcasts you did not finish and the songs you played last. Kept on this device only.'
        )}
      />
      {!ready || loading ? (
        <VideoGridSkeleton />
      ) : !items.length ? (
        <EmptyState icon={<Headphones />} title={t('Nothing to continue')}>
          {t('Podcasts you stop partway through and songs you play show here.')}
        </EmptyState>
      ) : (
        <div className="video-grid" data-continue>
          <ListeningCards items={items} className="removable" />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Super Likes

/** Super Like listings read at first, and each time the end comes near. */
const SL_PAGE = 48;

/** Videos people paid to Super Like, newest first: more as you scroll (Home shows 12). */
export function SuperlikesPage() {
  const page = useSuperlikePages(SL_PAGE);
  // The pages already read stay when the next one cannot be read.
  const listed = page.rows;
  const { groups, pending } = useSuperlikeGroups(listed);
  const [explain, setExplain] = useState(false);
  usePullRefresh(() => refetchShown('recent-superlikes'));
  // A Super Liked video its publisher deleted since: the first screenful is asked about first.
  const videos = useMemo(() => groups.map((g) => g.video), [groups]);
  const checked = useChecked(groups.length ? videos : undefined, FIRST_SCREEN);
  const waiting =
    page.isLoading ||
    (pending && !groups.length) ||
    (groups.length > 0 && !checked);
  const more = page.hasNextPage;
  // The next page failed (the first one is the full-page message below).
  const moreFailed = page.isError && Boolean(listed);
  const retry = (
    <Button
      size="sm"
      loading={page.isFetching}
      onClick={() => void (listed ? page.fetchNextPage() : page.refetch())}
    >
      {t('Try again')}
    </Button>
  );

  let body: ReactNode;
  if (page.isError && !listed)
    body = (
      <Banner tone="danger" action={retry}>
        {errorText(page.error)}
      </Banner>
    );
  else if (waiting)
    body = (
      <div
        className="sl-grid"
        role="status"
        aria-label={t('Loading Super Likes')}
      >
        <SuperlikeSkeletons count={8} />
      </div>
    );
  else if (!groups.length && !moreFailed)
    body = (
      <EmptyState icon={<Zap />} title={t('No Super Likes yet')}>
        {t(
          'A Super Like is a tip in QORT that goes straight to the creator. To send one, open a video and tap Super Like.'
        )}
      </EmptyState>
    );
  else
    body = (
      <>
        <div className="sl-grid">
          {groups.map((g) => (
            <SuperlikeCard key={g.key} group={g} />
          ))}
        </div>
        <Sentinel
          active={more && !page.isFetching && !pending && !page.isError}
          onVisible={() => void page.fetchNextPage()}
        />
        {moreFailed ? (
          <div className="mt-24">
            <Banner tone="danger" action={retry}>
              {errorText(page.error)}
            </Banner>
          </div>
        ) : (
          <ListEnd
            busy={page.isFetching || pending ? t('Loading more…') : null}
            end={!more ? t('You have reached the end.') : null}
          />
        )}
      </>
    );

  return (
    <>
      <SectionHead
        icon={<Zap />}
        iconClass="sl-head-icon"
        title="Super Likes"
        sub={
          groups.length
            ? superlikeSummary(groups)
            : t('Videos viewers tipped with QORT')
        }
        actions={
          <IconButton
            label={t('What is a Super Like?')}
            active={explain}
            aria-expanded={explain}
            onClick={() => setExplain((v) => !v)}
          >
            <Info />
          </IconButton>
        }
      />
      {explain && <SuperlikeExplain />}
      {body}
    </>
  );
}
