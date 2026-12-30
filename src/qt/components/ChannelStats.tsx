import clsx from 'clsx';
import { CalendarDays, ListVideo, MessageCircle, ThumbsUp, Tv, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChannelStats, Count } from '../lib/channelStats';
import { useChannelStats } from '../lib/channelStats';
import { compact, num, qortText, timeAgo } from '../lib/format';
import { locale, t, tc } from '../lib/i18n.ts';
import { channelPath, Link, useIsShown, useRoute } from '../lib/router';
import { isListKind, type ListKind } from '../lib/statLists';
import { usePullRefresh } from '../lib/touchGestures';
import { openStatList, StatListDialog } from './StatList';
import { T } from './T';
import { Skeleton } from './ui';
import '../styles/channel-stats.css';

/** "Super Likes" stays on one line. */
const joined = (label: string) => label.replace(/Super Like/g, 'Super\u00a0Like');

/** A number as far as it is known. One still being counted says so quietly; 0 is dimmed. */
function Figure({ c, format = num, w }: { c: Count | null | undefined; format?: (n: number) => string; w?: number }) {
  if (c === undefined) return <Skeleton w={w ?? 34} h="0.8em" className="stat-wait" />;
  if (c === null || (c.more === 'least' && !c.n))
    return (
      <span className="stat-zero" aria-label={t('could not be counted')}>
        –
      </span>
    );
  return (
    <span className={clsx(!c.n && !c.more && 'stat-zero', c.more === 'reading' && 'stat-reading')} aria-busy={c.more === 'reading' || undefined}>
      {format(c.n)}
      {c.more === 'least' && '+'}
    </span>
  );
}

/** `to`: a page of its own. `list`: what it counts, in a list over the page (nothing to open at 0). */
function Tile({ c, icon, label, to, list }: { c: Count | null | undefined; icon: ReactNode; label: string; to?: string; list?: ListKind }) {
  const inside = (
    <>
      <b className="ch-stat-n">
        <Figure c={c} />
      </b>
      <span className="ch-stat-l">
        {icon}
        {label}
      </span>
      {c?.qort != null && <span className="ch-stat-q">{qortText(c.qort)}</span>}
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className="ch-stat">
          {inside}
        </Link>
      ) : list && c && (c.n > 0 || c.more === 'reading') ? (
        <button type="button" className="ch-stat" aria-haspopup="dialog" onClick={() => openStatList(list)}>
          {inside}
        </button>
      ) : (
        <div className="ch-stat">{inside}</div>
      )}
    </li>
  );
}

/** A channel's statistics, under the header of its page. Each number appears as soon as it is counted. */
export function ChannelStatsRow({ name }: { name: string }) {
  const { statsOf, refresh } = useChannelStats([name], 'page');
  // The numbers come in by themselves: the pull does not wait for them.
  usePullRefresh(async () => void refresh());
  const s = statsOf(name);
  // In the address, so that Back from a video opened in the list comes back to the list. Not while this
  // page only waits under a video.
  const asked = useRoute().query.get('list');
  const shown = useIsShown();
  const list = shown && isListKind(asked) ? asked : null;
  return (
    <section className="ch-stats" aria-label={t('Channel statistics')}>
      <ul className="ch-stats-grid">
        <Tile c={s.videos} icon={<Tv />} label={t('Videos')} to={channelPath(name)} />
        <Tile c={s.likes} icon={<ThumbsUp />} label={t('Likes received')} list="likes" />
        <Tile c={s.superlikes} icon={<Zap />} label={joined(t('Super Likes received'))} list="superlikes" />
        <Tile c={s.given} icon={<Zap />} label={joined(t('Super Likes given'))} list="given" />
        <Tile c={s.comments} icon={<MessageCircle />} label={t('Comments received')} list="comments" />
        <Tile c={s.liked} icon={<ThumbsUp />} label={t('Videos liked')} list="liked" />
        <Tile c={s.wrote} icon={<MessageCircle />} label={t('Comments written')} list="wrote" />
        <Tile c={s.playlists} icon={<ListVideo />} label={t('Playlists')} to={`${channelPath(name)}?tab=playlists`} />
      </ul>
      <div className="ch-stats-since">
        <CalendarDays />
        {s.first === undefined ? s.videos === null ? '–' : <Skeleton w={170} h="0.8em" /> : s.first ? t('On Q-Tube since {date}', { date: new Date(s.first).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) }) : t('No videos published yet')}
      </div>
      {list && <StatListDialog key={list} name={name} kind={list} count={s[list]} />}
    </section>
  );
}

const CARD = [
  { key: 'videos', label: () => t('Videos'), one: () => t('Video'), icon: <Tv /> },
  { key: 'likes', label: () => t('Likes'), one: () => tc('noun', 'Like'), icon: <ThumbsUp /> },
  { key: 'superlikes', label: () => t('Super Likes'), one: () => t('Super Like'), icon: <Zap /> },
  { key: 'comments', label: () => t('Comments'), one: () => tc('noun', 'Comment'), icon: <MessageCircle /> },
] as const;

const isOne = (c: Count | null | undefined) => c?.n === 1 && !c.more;

/** What a channel received, on its card on Your channels. */
export function CardStats({ s }: { s: ChannelStats }) {
  return (
    <>
      <ul className="card-stats">
        {CARD.map(({ key, label, one, icon }) => (
          <li key={key}>
            {icon}
            <span className="card-stat-l">{isOne(s[key]) ? one() : label()}</span>
            <b>
              <Figure c={s[key]} format={compact} w={24} />
            </b>
            {Boolean(s[key]?.qort) && <span className="card-stat-q">{s[key]!.qort! >= 10_000 ? `${compact(s[key]!.qort)} QORT` : qortText(s[key]!.qort!)}</span>}
          </li>
        ))}
      </ul>
      <p className="card-stats-last">{s.last === undefined ? s.videos === null ? '–' : <Skeleton w={110} h="0.8em" /> : s.last ? t('Last video {when}', { when: timeAgo(s.last) }) : t('No videos yet')}</p>
    </>
  );
}

/** "12 videos" of the line below, with the number as far as it is known. */
function Total({ of, c }: { of: (typeof CARD)[number]['key']; c: Count | null | undefined }) {
  const props = {
    // "1+ likes", and none known yet: as for several.
    n: isOne(c) ? 1 : c && c.n !== 1 ? c.n : 2,
    tags: {
      b: () => (
        <b>
          <Figure c={c} w={26} />
        </b>
      ),
    },
  };
  if (of === 'videos') return <T one="<b>{n}</b> video" text="<b>{n}</b> videos" {...props} />;
  if (of === 'likes') return <T one="<b>{n}</b> like" text="<b>{n}</b> likes" {...props} />;
  if (of === 'comments') return <T one="<b>{n}</b> comment" text="<b>{n}</b> comments" {...props} />;
  return <T one="<b>{n}</b> Super Like" text="<b>{n}</b> Super Likes" {...props} />;
}

/** All your channels together, in one line. */
export function StatsTotal({ all }: { all: ChannelStats[] }) {
  const total = (key: (typeof CARD)[number]['key']): Count | null | undefined => {
    const of = all.map((s) => s[key]);
    if (of.includes(undefined)) return undefined;
    const known = of.filter((c): c is Count => Boolean(c));
    if (!known.length) return null;
    return {
      n: known.reduce((a, c) => a + c.n, 0),
      qort: known.reduce((a, c) => a + (c.qort ?? 0), 0),
      more: known.some((c) => c.more === 'reading') ? 'reading' : known.length < of.length || known.some((c) => c.more) ? 'least' : undefined,
    };
  };
  const supers = total('superlikes');
  return (
    <p className="stats-total">
      <span>
        <T n={all.length} one="<b>{n}</b> channel" text="<b>{n}</b> channels" tags={{ b: (x) => <b>{x}</b> }} />
      </span>
      {CARD.map(({ key }) => (
        <span key={key}>
          <Total of={key} c={key === 'superlikes' ? supers : total(key)} />
          {key === 'superlikes' && Boolean(supers?.qort) && ` (${qortText(supers!.qort!)})`}
        </span>
      ))}
    </p>
  );
}
