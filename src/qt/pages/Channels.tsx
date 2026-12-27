import { Check, Search, Users } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { CardStats, StatsTotal } from '../components/ChannelStats';
import { Avatar, Badge, Button, EmptyState, Skeleton } from '../components/ui';
import { byVideos, useChannelStats, useVideoCounts, type ChannelStats } from '../lib/channelStats';
import { HOST } from '../lib/core';
import { msg, t, tc, tn, tr } from '../lib/i18n.ts';
import { useAccountKnown, useActiveName, useSession } from '../lib/queries';
import { channelPath, Link, setQuery, useRoute } from '../lib/router';
import { noNameText, setActiveName, signIn } from '../lib/service';
import { toast } from '../lib/store';
import { usePullRefresh } from '../lib/touchGestures';
import '../styles/playlist.css';

type Sort = 'videos' | 'likes' | 'superlikes' | 'name';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'videos', label: msg('Most videos') },
  { value: 'likes', label: msg('Most likes') },
  { value: 'superlikes', label: msg('Most Super Likes') },
  { value: 'name', label: msg('Name') },
];
const NO_NAMES: string[] = [];

function use(n: string): void {
  try {
    setActiveName(n);
    toast.success(t('Now publishing as {name}', { name: n }), t('New videos, Revs, playlists, comments, likes and Super Likes use this name.'));
  } catch (e) {
    toast.fail(t('Could not switch the name'), e);
  }
}

/** One of your names. Drawn again only when something on it changes: there can be hundreds. */
const ChannelCard = memo(function ChannelCard({ name, primary, active, only, s }: { name: string; primary: boolean; active: boolean; only: boolean; s: ChannelStats }) {
  return (
    <div className={active ? 'card interactive name-card my-name-card active' : 'card interactive name-card my-name-card'}>
      <Link to={channelPath(name)} className="stretched my-name-link">
        <Avatar name={name} size={64} />
        <b className="truncate">{name}</b>
      </Link>
      <div className="my-name-tags">
        {primary && <Badge tone="outline">{tc('the main name', 'Primary')}</Badge>}
        {active ? (
          <Badge tone="accent" icon={<Check />}>
            {tc('the name in use', 'Active')}
          </Badge>
        ) : (
          !only && (
            <Button size="sm" className="my-name-use" onClick={() => use(name)} aria-label={t('Use {name}', { name })}>
              {tc('verb', 'Use')}
            </Button>
          )
        )}
      </div>
      <CardStats s={s} />
    </div>
  );
});

export function MyChannelsPage() {
  const session = useSession();
  const known = useAccountKnown();
  const active = useActiveName();
  const { query } = useRoute();
  const sort = SORTS.find((s) => s.value === query.get('sort'))?.value ?? 'videos';
  const [filter, setFilter] = useState('');
  const all = session?.names ?? NO_NAMES;
  const { statsOf, refresh } = useChannelStats(all, 'card');
  const videos = useVideoCounts(all, false);
  usePullRefresh(async () => void refresh());
  // The order changes when a whole number is there, not with every like that is read.
  const complete = all.every((n) => [statsOf(n).likes, statsOf(n).superlikes].every((c) => c !== undefined && c?.more !== 'reading'));
  const orderKey = complete ? all.map((n) => `${statsOf(n).videos?.n}/${statsOf(n).likes?.n}/${statsOf(n).superlikes?.n}`).join() : all.map(videos).join();
  const ordered = useMemo(() => {
    const byName = [...all].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
    if (sort === 'name') return byName;
    const n = (name: string, key: keyof Pick<ChannelStats, 'likes' | 'superlikes'>) => (complete ? (statsOf(name)[key]?.n ?? 0) : 0);
    const most = byVideos(
      byName.sort((a, b) => n(b, 'likes') - n(a, 'likes')),
      videos,
    );
    return sort === 'videos' ? most : most.sort((a, b) => n(b, sort) - n(a, sort));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- orderKey stands for the numbers
  }, [all, sort, orderKey]);
  if (!session)
    return known ? (
      <EmptyState
        icon={<Users />}
        title={t('Sign in to see your channels')}
        action={
          <Button variant="primary" onClick={() => void signIn()}>
            {t('Sign in')}
          </Button>
        }
      />
    ) : (
      <Skeleton h={200} />
    );
  const names = ordered.filter((n) => n.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <>
      <div className="page-head my-names-head">
        <div className="titles">
          <h1>{t('Your channels')}</h1>
          <p>{t('Every Qortal name on your account is a Q-Tube channel. The active one is the name you publish, comment and like as.')}</p>
        </div>
      </div>
      {all.length > 0 && (
        <div className="toolbar my-names-tools">
          <StatsTotal all={all.map(statsOf)} />
          {all.length > 8 && (
            <div className="input-wrap">
              <Search />
              <input className="input" placeholder={tn(all.length, 'Filter {n} channel…', 'Filter {n} channels…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
          )}
          {all.length > 1 && (
            <label className="ch-sort">
              <span className="faint">{tc('verb', 'Sort')}</span>
              <select className="select" value={sort} onChange={(e) => setQuery({ sort: e.target.value === 'videos' ? null : e.target.value })} aria-label={t('Sort channels')}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {tr(s.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {!names.length ? (
        <EmptyState icon={<Users />} title={all.length ? t('No channel matches') : noNameText(t('Your account has no Qortal name yet'))}>
          {all.length || session.namesUnread ? undefined : t('Register a name in {app} to start a channel.', { app: HOST })}
        </EmptyState>
      ) : (
        <div className="name-grid with-stats">
          {names.slice(0, 500).map((n) => (
            <ChannelCard key={n} name={n} primary={n === session.primaryName} active={n === active} only={all.length === 1} s={statsOf(n)} />
          ))}
        </div>
      )}
    </>
  );
}
