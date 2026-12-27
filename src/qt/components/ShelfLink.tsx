import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../lib/i18n.ts';
import { Link } from '../lib/router';
import { T } from './T';

/**
 * A row's title that opens the whole row: `to`, its own page (a link, so it can also open in a
 * new tab); `onClick`, the full list in place (Movies and TV Series rows). It goes inside the
 * row's heading. Screen readers hear "<title>, see all" (a text title is given as the name
 * itself: the hidden span alone made browsers read "<title> , see all"). A title too long for
 * its row ends in "…" on one line, the chevron right after it.
 */
export function ShelfLink({
  to,
  onClick,
  children,
}: {
  to?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const label =
    typeof children === 'string'
      ? t('{title}, see all', { title: children })
      : undefined;
  const inner = (
    <>
      <T
        text="<name>{title}</name><more>, see all</more>"
        tags={{
          name: (x) => <span className="shelf-link-text">{x}</span>,
          more: (x) => <span className="sr-only">{x}</span>,
        }}
        vars={{ title: children }}
      />
      <ChevronRight className="shelf-link-chev" aria-hidden="true" />
    </>
  );
  return to ? (
    <Link to={to} className="shelf-link" aria-label={label}>
      {inner}
    </Link>
  ) : (
    <button
      type="button"
      className="shelf-link"
      onClick={onClick}
      aria-label={label}
    >
      {inner}
    </button>
  );
}
