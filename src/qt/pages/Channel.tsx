import { Bell, Check, Copy, Eye, EyeOff, HardDrive, ListPlus, ListVideo, MoreHorizontal, PenLine, Search, Tags, Tv, Upload, UserCheck, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ChannelStatsRow } from '../components/ChannelStats';
import { ChannelRevRow } from '../components/rev/RevRow';
import { OlderLeft } from '../components/olderGenres/OlderLeft';
import { openPlaylistEditor } from '../components/playlist/actions';
import { LoadError } from '../components/playlist/LoadError';
import { Avatar, Badge, Button, EmptyState, IconButton, Menu, MenuItem, Segmented } from '../components/ui';
import { RichText } from '../components/RichText';
import { T } from '../components/T';
import { encoded } from '../lib/appLinks';
import { nameBanner, shortAddress, timeAgo } from '../lib/format';
import { msg, t, tc, tr } from '../lib/i18n.ts';
import { useAccountKnown, useActiveName, useChannel, useChannelPlaylists, useFollow, useSession, useSetActiveName, useSubscribe } from '../lib/queries';
import { channelPath, navigate, setQuery, useRoute } from '../lib/router';
import { hideChannel, showChannel, useChannelHidden } from '../lib/hidden';
import { forgetRevFailures } from '../lib/revReady';
import { isMine } from '../lib/service';
import { toast, useUi } from '../lib/store';
import { useFind } from '../lib/useFind';
import { refetchShown, usePullRefresh } from '../lib/touchGestures';
import type { PlaylistCard } from '../lib/types';
import { copyAndSay } from '../lib/clipboard';
import { FeedGrid } from './Feed';
import { PlaylistGrid } from './Home';
import '../styles/playlist.css';

const ChannelEditor = lazy(() => import('../components/ChannelEditor'));

type PlaylistSort = 'new' | 'updated' | 'az';
const SORTS: { value: PlaylistSort; label: string }[] = [
  { value: 'new', label: msg('Newest') },
  { value: 'updated', label: msg('Recently updated') },
  { value: 'az', label: msg('A–Z') },
];

function sortPlaylists(items: PlaylistCard[], sort: PlaylistSort): PlaylistCard[] {
  if (sort === 'new') return items;
  const out = [...items];
  if (sort === 'updated') out.sort((a, b) => (b.updated ?? b.created) - (a.updated ?? a.created));
  else out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }));
  return out;
}

/** "Recently updated" and "A–Z" sort the whole list: the rest is loaded first, up to this many pages of 30. */
const SORT_PAGES = 10;

/** The channel's playlists: 30 at a time, sorted as chosen; the owner can start one from here. */
function ChannelPlaylists({ name, own, sort }: { name: string; own: string | null; sort: PlaylistSort }) {
  const lists = useChannelPlaylists(name);
  const items = useMemo(() => sortPlaylists(lists.items, sort), [lists.items, sort]);
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = lists;
  // Also when a page holds only deleted playlists: the next one may have some.
  const filling = hasNextPage && !isFetchNextPageError && (sort !== 'new' || !items.length) && (lists.data?.pages.length ?? 0) < SORT_PAGES;
  useEffect(() => {
    if (filling && !isFetching) void fetchNextPage();
  }, [filling, isFetching, fetchNextPage]);
  if (lists.isError && !items.length) return <LoadError what={t('The playlists could not be loaded.')} error={lists.error} retry={() => void lists.refetch()} />;
  if (!lists.isLoading && !filling && !items.length)
    return (
      <EmptyState
        icon={<ListVideo />}
        title={own ? t('You have no playlists on this channel yet') : t('No playlists on this channel yet')}
        action={
          own ? (
            <Button variant="primary" icon={<ListPlus />} onClick={() => openPlaylistEditor({ mode: 'new', name: own })}>
              {t('New playlist')}
            </Button>
          ) : undefined
        }
      >
        {own ? t('Put your videos, or anyone’s, in an order others can play through.') : undefined}
      </EmptyState>
    );
  return (
    <>
      {isFetchNextPageError && <LoadError what={sort === 'new' ? t('More playlists could not be loaded.') : t('Not all playlists could be loaded, so some are missing here.')} error={lists.error} busy={isFetching} retry={() => void fetchNextPage()} />}
      <PlaylistGrid items={items} loading={lists.isLoading || filling} showChannel={false} />
      {hasNextPage && !filling && !isFetchNextPageError && (
        <div className="row mt-16 ch-more">
          <Button variant="ghost" loading={lists.isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {t('Load more playlists')}
          </Button>
        </div>
      )}
    </>
  );
}

/** The channel's description: four lines, and Show more when there is more to read. */
function ChannelAbout({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Checked again when the width changes (rotation, the GO frame, the side bar).
    const ro = new ResizeObserver(() => {
      if (!el.classList.contains('open')) setCut(el.scrollHeight > el.clientHeight + 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <>
      <p ref={ref} className={open ? 'channel-about open' : 'channel-about'}>
        {/* `elsewhere`: there is no video on this page, so a time such as "Live at 20:00" stays plain text. */}
        <RichText text={text} mentions="known" elsewhere />
      </p>
      {(cut || open) && (
        <Button variant="ghost" size="sm" className="channel-about-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('Show less') : t('Show more')}
        </Button>
      )}
    </>
  );
}

export function ChannelPage({ name }: { name: string }) {
  const { path, query } = useRoute();
  // `/channel/<name>/playlists` (the original app's links) opens the Playlists tab too.
  const section = path.split('/').filter(Boolean)[2];
  const tab = query.get('tab') === 'playlists' || (section === 'playlists' && query.get('tab') !== 'videos') ? 'playlists' : 'videos';
  const sortParam = query.get('sort');
  const sort: PlaylistSort = sortParam === 'updated' || sortParam === 'az' ? sortParam : 'new';
  const { data: ch, isLoading } = useChannel(name);
  // A subscription made before the account is known would not be the account's.
  const accountKnown = useAccountKnown();
  // The Videos tab is refreshed by its grid (pages/Feed.tsx).
  usePullRefresh(() => {
    forgetRevFailures();
    return refetchShown('channel', 'chdesc', 'playlists', 'channel-revs');
  });
  const follow = useFollow();
  const subscribe = useSubscribe();
  const openStudio = useUi((s) => s.openStudio);
  const session = useSession();
  const active = useActiveName();
  const setActiveName = useSetActiveName();
  const [editing, setEditing] = useState(false);
  // Hidden with "Hide this channel": its videos, Revs, playlists and comments show nowhere, this
  // page included. Your own channels cannot be hidden.
  const mine = Boolean(ch?.isMine) || isMine(name);
  const hidden = useChannelHidden(name) && !mine;
  // The name as the account holds it (the route may differ in case): publishes use this one.
  const own = ch?.isMine ? (session?.names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? ch.name) : null;
  const isActive = Boolean(own && active && own.toLowerCase() === active.toLowerCase());
  const setTab = (v: string) => {
    const tabQ = v === 'videos' ? null : v;
    if (section) navigate(`${channelPath(name)}${tabQ ? `?tab=${tabQ}` : ''}`, { replace: true });
    else setQuery({ tab: tabQ, sort: null });
  };
  const switchToThis = () => {
    if (!own) return;
    try {
      setActiveName(own);
      toast.success(t('Now publishing as {name}', { name: own }), t('New videos, Revs, playlists, comments, likes and Super Likes use this name.'));
    } catch (e) {
      toast.fail(t('Could not switch the name'), e);
    }
  };
  return (
    <>
      <div className="channel-banner" style={nameBanner(name)} />
      <div className="channel-hero">
        <Avatar name={name} size={96} ring="play" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row gap-8 wrap">
            <h1 className="truncate">{name}</h1>
            {ch?.isMine && <Badge tone="accent">{t('Your channel')}</Badge>}
            {ch?.followed && <Badge icon={<HardDrive />}>{t('Hosted on your node')}</Badge>}
          </div>
          <div className="muted mt-4" style={{ fontSize: 13 }}>
            {isLoading ? t('Loading…') : ch?.owner ? `${t('Owner {address}', { address: shortAddress(ch.owner) })} · ${tc('a name', 'registered {when}', { when: ch.registered ? timeAgo(ch.registered) : '—' })}` : t('Not a registered name')}
          </div>
          {/* A hidden channel's own words (and links) are left out too. */}
          {ch?.description && !hidden && <ChannelAbout key={name} text={ch.description} />}
          {own && ch && !ch.description && (
            <button type="button" className="channel-about-add" onClick={() => setEditing(true)}>
              <PenLine /> {t('Add a channel description')}
            </button>
          )}
          {own && !isActive && (session?.names.length ?? 0) > 1 && (
            <div className="channel-use-name">
              <span className="faint">
                <T text="You are publishing as <b>{name}</b>." tags={{ b: (x) => <b>{x}</b> }} vars={{ name: active }} />
              </span>
              <Button size="sm" icon={<UserCheck />} onClick={switchToThis}>
                {t('Use this name')}
              </Button>
            </div>
          )}
          {own && <OlderLeft name={own} />}
        </div>
        <div className="row">
          {own ? (
            <>
              <Button variant="primary" icon={<Upload />} onClick={() => openStudio({ kind: 'upload', name: own })}>
                {t('Publish')}
              </Button>
              <Button icon={<ListPlus />} onClick={() => openPlaylistEditor({ mode: 'new', name: own })}>
                {t('New playlist')}
              </Button>
              <Button icon={<PenLine />} onClick={() => setEditing(true)}>
                {t('Edit channel')}
              </Button>
            </>
          ) : hidden && !ch?.subscribed ? null : (
            // While it is hidden the page offers Show again, not Subscribe (its videos would show
            // nowhere); a subscription it already has can still be ended.
            <Button variant={ch?.subscribed ? 'secondary' : 'primary'} icon={ch?.subscribed ? <Check /> : <Bell />} disabled={!accountKnown || (!ch && isLoading)} onClick={() => subscribe.mutate({ name, on: !ch?.subscribed })}>
              {ch?.subscribed ? t('Subscribed') : t('Subscribe')}
            </Button>
          )}
          <Menu
            trigger={(open) => (
              <IconButton label={tc('more to do', 'More')} onClick={open}>
                <MoreHorizontal />
              </IconButton>
            )}
          >
            {(close) => (
              <>
                {own && (
                  <MenuItem
                    icon={<PenLine />}
                    onClick={() => {
                      close();
                      setEditing(true);
                    }}
                  >
                    {t('Edit channel')}
                  </MenuItem>
                )}
                {own && (
                  <MenuItem
                    icon={<Tags />}
                    onClick={() => {
                      close();
                      navigate(channelPath(own, 'genres'));
                    }}
                  >
                    {t('Genres of older titles')}
                  </MenuItem>
                )}
                {own && !isActive && (
                  <MenuItem
                    icon={<UserCheck />}
                    onClick={() => {
                      close();
                      switchToThis();
                    }}
                  >
                    {t('Use this name')}
                  </MenuItem>
                )}
                {!mine && (
                  <MenuItem
                    icon={ch?.followed ? <Check /> : <HardDrive />}
                    onClick={() => {
                      close();
                      follow.mutate({ name, follow: !ch?.followed });
                    }}
                  >
                    {ch?.followed ? t('Stop hosting (unfollow)') : t('Host on my node (follow)')}
                  </MenuItem>
                )}
                <MenuItem
                  icon={<Copy />}
                  onClick={() => {
                    close();
                    copyAndSay(`qortal://APP/Q-Tube/channel/${encoded(name)}`, () => toast.success(t('Channel link copied'), t('Paste it in Q-Chat, a Q-App or a message.')));
                  }}
                >
                  {t('Copy channel link')}
                </MenuItem>
                {!mine && (
                  <MenuItem
                    icon={hidden ? <Eye /> : <EyeOff />}
                    onClick={() => {
                      close();
                      if (hidden) showChannel(name);
                      else hideChannel(name);
                    }}
                  >
                    {hidden ? t('Show this channel again') : t('Hide this channel')}
                  </MenuItem>
                )}
              </>
            )}
          </Menu>
        </div>
      </div>
      {editing && own && (
        <Suspense fallback={null}>
          <ChannelEditor name={own} onClose={() => setEditing(false)} />
        </Suspense>
      )}
      {hidden ? (
        <EmptyState
          icon={<EyeOff />}
          title={t('You hid this channel')}
          action={
            <Button variant="primary" icon={<Eye />} onClick={() => showChannel(name)}>
              {t('Show again')}
            </Button>
          }
        >
          {t('Its videos, Revs, playlists and comments do not show anywhere in Q-Tube on this device.')}
        </EmptyState>
      ) : (
        <ChannelContent name={name} own={own} tab={tab} sort={sort} setTab={setTab} />
      )}
    </>
  );
}

/** The channel's numbers and Revs, then its videos or playlists (not while it is hidden). */
function ChannelContent({ name, own, tab, sort, setTab }: { name: string; own: string | null; tab: 'videos' | 'playlists'; sort: PlaylistSort; setTab: (v: string) => void }) {
  const { text: q, setText: setQ, find: search } = useFind();
  return (
    <>
      <ChannelStatsRow key={name} name={name} />
      <ChannelRevRow key={`revs-${name}`} name={name} />
      <div className="toolbar">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'videos', label: t('Videos'), icon: <Tv /> },
            { value: 'playlists', label: t('Playlists'), icon: <ListVideo /> },
          ]}
        />
        <span className="grow" />
        {tab === 'videos' && (
          <>
            <div className="input-wrap">
              <Search />
              <input className="input" placeholder={t('Search {name}’s videos…', { name })} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {q && (
              <Button variant="ghost" size="sm" icon={<X />} onClick={() => setQ('')}>
                {tc('a search box', 'Clear')}
              </Button>
            )}
          </>
        )}
        {tab === 'playlists' && (
          <label className="ch-sort">
            <span className="faint">{tc('verb', 'Sort')}</span>
            <select className="select" value={sort} onChange={(e) => setQuery({ sort: e.target.value === 'new' ? null : e.target.value })} aria-label={t('Sort playlists')}>
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {tr(s.label)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {tab === 'videos' ? (
        <FeedGrid
          key={`${name}/${search}`}
          q={{ names: [name], query: search || undefined }}
          showChannel={false}
          emptyTitle={search ? t('No video of this channel matches') : t('No videos on this channel yet')}
          emptyText={search ? t('Try other words.') : t('Videos published under this name will show up here.')}
        />
      ) : (
        <ChannelPlaylists name={name} own={own} sort={sort} />
      )}
    </>
  );
}
