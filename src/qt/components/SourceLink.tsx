import clsx from 'clsx';
import { ExternalLink } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { SourceTarget } from '../lib/sources/links';
import { webAddressHere } from '../lib/sources/web';
import '../styles/source-link.css';
import { Button, MenuItem } from './ui';
import { openWebLink } from './WebLink';

/** What a press opens, as a whole sentence. */
function opensText({ app, opens }: SourceTarget): string {
  switch (opens) {
    case 'song':
      return `Open this song in ${app}`;
    case 'artist':
      return `Open the songs of this artist in ${app}`;
    case 'publisher':
      return `Open the songs of this publisher in ${app}`;
    case 'album':
      return `Open this album in ${app}`;
    case 'title':
      return `Open this title in ${app}`;
    case 'person':
      return `Open this person in ${app}`;
    case 'episode':
      return `Open this episode in ${app}`;
    case 'comment':
      return `Open this comment in ${app}`;
  }
}

/**
 * The name of the app something comes from, as a link to it there, in a new tab. Without an address
 * (`to` null) it is `name`, as plain text. It can stand in a card or row that opens something else
 * on a press, but not inside of a link or button.
 */
export function SourceLink({
  to,
  name,
  className,
}: {
  to: SourceTarget | null;
  name?: string;
  className?: string;
}) {
  if (!to) return <span className={className}>{name}</span>;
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
      aria-label={opensText(to)}
      data-tip={opensText(to)}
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

/** "Open in Subscreen": a button of its own, where no line names the app. */
export function OpenInSource({ to }: { to: SourceTarget | null }) {
  return (
    to && (
      <Button
        size="sm"
        icon={<ExternalLink />}
        data-tip="Opens in a new tab"
        onClick={() => openWebLink(to.link)}
      >
        {`Open in ${to.app}`}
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
        {`Open in ${to.app}`}
      </MenuItem>
    )
  );
}
