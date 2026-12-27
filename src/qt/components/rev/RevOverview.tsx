// All Revs, over the one that plays, as in Torq: picking one plays it, the X goes back.
import { Clapperboard, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { t, tc } from '../../lib/i18n.ts';
import type { Rev } from '../../lib/rev';
import type { Story } from '../../lib/revStories.ts';
import { channelPath, Link } from '../../lib/router';
import { useLayer } from '../../lib/store';
import { T } from '../T';
import { Avatar, IconButton } from '../ui';
import { keepTabIn } from './keepTab';
import { RevGrid, RevGridWait } from './RevGrid';

export default function RevOverview({
  rows,
  days,
  current,
  loading,
  onMore,
  onPick,
  onClose,
}: {
  rows: readonly Story<Rev>[];
  /** One channel's Revs, a row for each day. */
  days: boolean;
  /** The Rev that plays under it. */
  current: string | null;
  /** More are on their way. */
  loading: boolean;
  /** The end of it comes near: more may be made ready (not there: none are left). */
  onMore?: () => void;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  useLayer(true, onClose);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const some = rows.length > 0;

  // Opens on the one playing.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || !some) return;
    placed.current = true;
    scroll.current
      ?.querySelector('.rg-tile[data-playing]')
      ?.scrollIntoView({ block: 'center' });
  }, [some]);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);

  const more = useRef(onMore);
  useEffect(() => {
    more.current = onMore;
  });
  const watch = Boolean(onMore);
  useEffect(() => {
    const el = end.current;
    if (!el || !watch) return;
    const io = new IntersectionObserver(
      (all) => {
        if (all.some((e) => e.isIntersecting)) more.current?.();
      },
      { root: scroll.current, rootMargin: '900px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);

  const owner = days ? rows[0]?.name : undefined;
  return (
    <div
      ref={panel}
      className="rv-grid"
      role="region"
      aria-label={owner ? t('{name}’s Revs', { name: owner }) : t('All Revs')}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && panel.current) keepTabIn(e, panel.current);
      }}
    >
      <div className="rv-grid-head">
        <h2>
          {owner ? (
            <T
              text="<a>{name}</a>’s Revs"
              tags={{
                a: (x) => (
                  <Link to={channelPath(owner)} className="rg-who">
                    <Avatar name={owner} size={32} ring={false} />
                    <span>{x}</span>
                  </Link>
                ),
              }}
              vars={{ name: owner }}
            />
          ) : (
            <>
              <Clapperboard aria-hidden /> Revs
            </>
          )}
        </h2>
        <IconButton
          label={tc('the page of them', 'Close all Revs')}
          onClick={onClose}
        >
          <X />
        </IconButton>
      </div>
      <div ref={scroll} className="rg-scroll">
        {some ? (
          <RevGrid rows={rows} days={days} current={current} onPick={onPick} />
        ) : (
          <RevGridWait />
        )}
        <div ref={end} />
        {some && loading && (
          <p className="rg-loading" role="status">
            {t('Getting more Revs ready…')}
          </p>
        )}
      </div>
    </div>
  );
}
