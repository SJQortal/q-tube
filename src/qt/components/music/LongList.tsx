import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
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
  /** The row with the keyboard's focus stays too, also far away: without it the focus would be lost. */
  const [focused, setFocused] = useState<{ i: number; key: Key } | null>(null);
  const onFocus = (e: FocusEvent) => {
    // (What a row opens elsewhere on the page, its menu, tells of its focus here too.)
    const row = list.current!.contains(e.target) && e.target.closest('li');
    if (!row) return;
    const i = row.ariaPosInSet ? Number(row.ariaPosInSet) - 1 : -1;
    if (i >= 0 && i < count) setFocused({ i, key: rowKey(i) });
  };
  const onBlur = (e: FocusEvent) => {
    // The whole window lost it: it comes back to the row. (No list: the page with it is going away.)
    if (document.hasFocus() && !list.current?.contains(e.relatedTarget))
      setFocused(null);
  };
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
  /** Scrolled away from the row with the focus (Page Down), Tab goes on in the rows on screen. */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = list.current!;
    const row =
      el.contains(e.target as Node) && (e.target as Element).closest('li');
    if (!row) return;
    const port = scrollerOf(el);
    const from =
      port === document.documentElement ? 0 : port.getBoundingClientRect().top;
    const to = from + port.clientHeight;
    const at = row.getBoundingClientRect();
    if (at.bottom > from && at.top < to) return;
    const next = [...el.children].find((li) => {
      const r = li.getBoundingClientRect();
      return r.top >= from && r.bottom <= to;
    });
    const button = next?.querySelector<HTMLElement>('button, a[href]');
    if (!button) return;
    e.preventDefault();
    button.focus();
  };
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
  const end = Math.min(last, count);
  const held =
    focused && focused.i < count && rowKey(focused.i) === focused.key
      ? focused.i
      : -1;
  const others = [...new Set([keep, held])]
    .filter((i) => i >= 0 && i < count && (i < first || i >= end))
    .sort((a, b) => a - b);
  others.filter((i) => i < first).forEach(add);
  for (let i = first; i < end; i++) add(i);
  others.filter((i) => i >= end).forEach(add);
  return (
    <ul
      ref={list}
      className={className ? `long-list ${className}` : 'long-list'}
      aria-label={label}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      style={{ height: count * rowHeight }}
    >
      {rows}
    </ul>
  );
}
