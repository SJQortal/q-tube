import clsx from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tc } from '../lib/i18n.ts';
import { scrollMotion } from '../lib/motion';
import { useFirstInView, useRowSpot } from '../lib/rowSpot';
import { ShelfLink } from './ShelfLink';
import { IconButton } from './ui';

/**
 * A titled row that scrolls sideways, with arrow buttons. `to`: the title opens the row's own page.
 * `count`: the cards in it now (0 while they load), `first`: what names the first of them.
 * `trackClass`: for cards of another width than a video's.
 */
export function ShelfRow({
  title,
  icon,
  action,
  to,
  count,
  first = '',
  trackClass,
  continued,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  to?: string;
  count: number;
  first?: string;
  trackClass?: string;
  /** Continue watching: a card's actions (long press, right-click) offer its X too (VideoActions). */
  continued?: boolean;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const measure = () => {
    const el = track.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft < 8,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
    });
  };
  // Back on its page: the row opens where it was scrolled sideways.
  const spot = useRowSpot(to, track, count);
  useEffect(measure, [count]);
  useFirstInView(track, first, edges.start);
  const scroll = (dir: number) => {
    spot.leave();
    track.current?.scrollBy({
      left: dir * track.current.clientWidth * 0.85,
      behavior: scrollMotion(),
    });
  };
  return (
    <section className="shelf" data-continue={continued || undefined}>
      <div className="shelf-head">
        {icon}
        <h2>{to ? <ShelfLink to={to}>{title}</ShelfLink> : title}</h2>
        <span className="grow" />
        {action}
        <span className="shelf-arrows">
          <IconButton
            label={tc('along the row', 'Back')}
            size="sm"
            disabled={edges.start}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label={tc('along the row', 'Forward')}
            size="sm"
            disabled={edges.end}
            onClick={() => scroll(1)}
          >
            <ChevronRight />
          </IconButton>
        </span>
      </div>
      <div
        ref={track}
        className={clsx(
          'shelf-track',
          trackClass,
          !edges.start && 'fade-start',
          !edges.end && 'fade-end'
        )}
        onScroll={() => {
          measure();
          spot.onScroll();
        }}
        onPointerDown={spot.leave}
        onWheel={spot.leave}
      >
        {children}
      </div>
    </section>
  );
}
