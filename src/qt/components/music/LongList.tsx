import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Key,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { scrollerOf } from '../../lib/scroller';

/** Rows kept ready above and below what shows. */
const SPARE = 6;

/**
 * A list of any length: only the rows on screen (and a few around them) are there. All rows are
 * `rowHeight` px high. It scrolls with whatever it is in. `rowStyle`: added to a row's own style
 * (its place is its `transform`).
 */
export function LongList({
  count,
  rowHeight,
  rowKey,
  children,
  label,
  className,
  rowStyle,
  keep = -1,
}: {
  count: number;
  rowHeight: number;
  rowKey: (i: number) => Key;
  children: (i: number) => ReactNode;
  label: string;
  className?: string;
  rowStyle?: (i: number) => CSSProperties | undefined;
  /** A row that stays also when it is not on screen (it is being dragged). */
  keep?: number;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [[first, last], setShown] = useState([0, 20]);
  useLayoutEffect(() => {
    const el = list.current!;
    const port = scrollerOf(el);
    let frame = 0;
    const look = () => {
      frame = 0;
      const { top } = el.getBoundingClientRect();
      const from =
        port === document.documentElement
          ? 0
          : port.getBoundingClientRect().top;
      const a = Math.max(0, Math.floor((from - top) / rowHeight) - SPARE);
      const b = Math.max(
        a,
        Math.ceil((from + port.clientHeight - top) / rowHeight) + SPARE
      );
      setShown((s) => (s[0] === a && s[1] === b ? s : [a, b]));
    };
    const later = () => {
      // In the same frame, or a fast scroll shows the empty place first.
      frame ||= requestAnimationFrame(() => flushSync(look));
    };
    look();
    const target: HTMLElement | Window =
      port === document.documentElement ? window : port;
    target.addEventListener('scroll', later, { passive: true });
    // The window, the page around it or what is above it changes size.
    const sized = new ResizeObserver(later);
    sized.observe(port);
    if (el.parentElement) sized.observe(el.parentElement);
    return () => {
      cancelAnimationFrame(frame);
      target.removeEventListener('scroll', later);
      sized.disconnect();
    };
  }, [rowHeight, count]);
  const rows: ReactNode[] = [];
  const add = (i: number) =>
    rows.push(
      <li
        key={rowKey(i)}
        aria-posinset={i + 1}
        aria-setsize={count}
        style={{
          height: rowHeight,
          transform: `translateY(${i * rowHeight}px)`,
          ...rowStyle?.(i),
        }}
      >
        {children(i)}
      </li>
    );
  if (keep >= 0 && keep < first) add(keep);
  for (let i = first; i < Math.min(last, count); i++) add(i);
  if (keep >= last && keep < count) add(keep);
  return (
    <ul
      ref={list}
      className={className ? `long-list ${className}` : 'long-list'}
      aria-label={label}
      style={{ height: count * rowHeight }}
    >
      {rows}
    </ul>
  );
}
