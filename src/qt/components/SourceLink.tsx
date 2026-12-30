import clsx from 'clsx';
import { ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';
import { t } from '../lib/i18n.ts';
import type { SourceTarget } from '../lib/sources/links';
import { webAddressHere } from '../lib/sources/web';
import { entryText, opensText } from '../lib/sources/words';
import '../styles/source-link.css';
import { Button, MenuItem } from './ui';
import { openWebLink } from './WebLink';

/**
 * The name of the app something comes from, as a link to it there, in a new tab. Without an address
 * (`to` null) it is `name`, as plain text. It can stand in a card or row that opens something else
 * on a press, but not inside of a link or button. `says`: what it says of itself (its tooltip, and
 * to a screen reader) when that is more than what a press opens.
 */
export function SourceLink({
  to,
  name,
  says,
  className,
}: {
  to: SourceTarget | null;
  name?: string;
  says?: string;
  className?: string;
}) {
  if (!to) return <span className={className}>{name}</span>;
  const label = says ?? opensText(to);
  const web = webAddressHere(to.link);
  const open = (e: MouseEvent) => {
    // Not the card around it, and not Core's own handler, which would leave this page for the link.
    e.stopPropagation();
    if (web) return;
    e.preventDefault();
    openWebLink(to.link);
  };
  return (
    <a
      href={web ?? to.link}
      target="_blank"
      rel="noopener noreferrer"
      className={clsx('source-link', className)}
      aria-label={label}
      data-tip={label}
      onClick={open}
      onAuxClick={(e) => {
        if (e.button === 1) open(e);
      }}
    >
      <span className="truncate">{name ?? to.app}</span>
      <ExternalLink aria-hidden />
    </a>
  );
}

/** "Open in Subscreen": a button of its own, where no line names the app (entryText). */
export function OpenInSource({ to }: { to: SourceTarget | null }) {
  return (
    to && (
      <Button
        size="sm"
        icon={<ExternalLink />}
        data-tip={t('Opens in a new tab')}
        onClick={() => openWebLink(to.link)}
      >
        {entryText(to)}
      </Button>
    )
  );
}

/** The same in a menu. */
export function OpenInSourceItem({
  to,
  close,
}: {
  to: SourceTarget | null;
  close: () => void;
}) {
  return (
    to && (
      <MenuItem
        icon={<ExternalLink />}
        onClick={() => {
          close();
          openWebLink(to.link);
        }}
      >
        {entryText(to)}
      </MenuItem>
    )
  );
}
