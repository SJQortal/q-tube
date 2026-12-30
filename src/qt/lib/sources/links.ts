// Where something that another Q-App published opens in that app. One place knows their addresses,
// each as that app reads or shares it itself. Pure, so that it can be tested on its own.
import { badPart } from '../appLink.ts';
import { encoded } from '../appLinks.ts';
import type { Song } from '../music/types.ts';
import { isSubwireEpisode } from './subwire.ts';

export type SourceApp =
  'earbump' | 'qmusic' | 'qshare' | 'subscreen' | 'subwire' | 'torq';

/** `label`: how it is shown; `name`: the name it is published under. */
const APPS: Record<SourceApp, { label: string; name: string }> = {
  // Two apps show these songs. "Ear-Bump" (0.4.1) has no address for a song, and its pages of an
  // artist and of an album show only what the app has listed before: nothing in a new tab.
  // "earbump" (titled "Ear-Bump (Updated)") reads the songs of such a page itself.
  earbump: { label: 'Ear-Bump', name: 'earbump' },
  qmusic: { label: 'Q-Music', name: 'Q-Music' },
  qshare: { label: 'Q-Share', name: 'Q-Share' },
  subscreen: { label: 'Subscreen', name: 'Subscreen' },
  subwire: { label: 'SubWire', name: 'SubWire' },
  torq: { label: 'Torq', name: 'Torq' },
};
export const sourceLabel = (source: SourceApp): string => APPS[source].label;

/** What the address shows: the very thing, or the nearest page its app has for it. */
export type Opens =
  | 'song'
  | 'artist'
  | 'publisher'
  | 'album'
  | 'collection'
  | 'title'
  | 'person'
  | 'episode'
  | 'comment';

export interface SourceTarget {
  /** The app's name, as it is shown. */
  app: string;
  /** Its `qortal://` address. */
  link: string;
  opens: Opens;
}

interface Resource {
  /** Its publisher. */
  name: string;
  identifier: string;
}

export type SourceItem =
  /** `listedAs`: the artist as Ear-Bump lists it (earbumpArtist in ../music/parse.ts). */
  | ({ source: 'earbump'; listedAs?: string | null } & Resource)
  | ({ source: 'qmusic' } & Resource)
  /** A share, by the identifier of its document (`qshare_file_…_metadata`). */
  | ({ source: 'qshare' } & Resource)
  /** A movie, series or collection. `episode`: its place in the series, from 0. */
  | ({ source: 'subscreen'; service: string; episode?: number } & Resource)
  /** Someone in a cast, by the key of the name (personNameKey). */
  | { source: 'subscreen'; person: string }
  /** An article or episode. */
  | ({ source: 'subwire' } & Resource)
  /** A comment in the Torq Standard, or a post. */
  | ({ source: 'torq' } & Resource);

/** A part that an address cannot have: empty, a step up the path, more than one part, or unseen. */
const unfit = (part: string): boolean =>
  !part.trim() || badPart(part) || /\p{Cc}/u.test(part);

function at(
  source: SourceApp,
  opens: Opens,
  parts: readonly string[],
  query = ''
): SourceTarget | null {
  if (parts.some(unfit)) return null;
  const { label, name } = APPS[source];
  const path = [name, ...parts].map(encoded).join('/');
  return { app: label, opens, link: `qortal://APP/${path}${query}` };
}

/** A collection of Q-Share. */
export const shareCollectionTarget = (r: Resource): SourceTarget | null =>
  at('qshare', 'collection', ['collection', r.name, r.identifier]);

/** Where it opens in its own app; null when there is no address that would show it. */
export function sourceTarget(item: SourceItem): SourceTarget | null {
  switch (item.source) {
    case 'earbump': {
      // No page of one song: the list of its artist, else the one of its publisher. The app decodes
      // these names twice, and a "%" left in one breaks it.
      const page = (
        opens: Opens,
        path: string,
        of: string | null | undefined
      ) => (!of || of.includes('%') ? null : at('earbump', opens, [path, of]));
      return (
        page('artist', 'all-songs', item.listedAs) ??
        page('publisher', 'publishers', item.name)
      );
    }
    case 'qmusic':
      return at('qmusic', 'song', ['songs', item.name, item.identifier]);
    case 'qshare':
      return at('qshare', 'album', ['share', item.name, item.identifier]);
    case 'subwire':
      return at('subwire', 'episode', [
        'publication',
        item.name,
        item.identifier,
      ]);
    case 'torq':
      return at('torq', 'comment', ['post', item.name, item.identifier]);
    case 'subscreen': {
      if ('person' in item)
        return at('subscreen', 'person', ['person', item.person]);
      const { service, name, identifier, episode } = item;
      const query =
        episode !== undefined && Number.isInteger(episode) && episode >= 0
          ? `?episode=${episode}`
          : '';
      return at(
        'subscreen',
        'title',
        ['title', service, name, identifier],
        query
      );
    }
  }
}

/** A song in the app it was published with; a track of a share opens the share. */
export function songTarget(
  s: Pick<Song, 'source' | 'name' | 'identifier' | 'albumKey' | 'listedAs'>
): SourceTarget | null {
  // A video of Q-Tube is at home here.
  if (s.source === 'qtube') return null;
  if (s.source !== 'qshare') return sourceTarget({ ...s, source: s.source });
  if (!s.albumKey) return null;
  const cut = s.albumKey.lastIndexOf('/');
  return sourceTarget({
    source: 'qshare',
    name: s.albumKey.slice(0, cut),
    identifier: s.albumKey.slice(cut + 1),
  });
}

/** What a comment is about (CommentThread in ../threads.ts). */
interface Thread {
  subject: string;
  publisher: string;
  screen?: boolean;
}

/** The resource a thread is about, from its subject; null for anything else. */
function aboutOf(thread: Thread): (Resource & { service: string }) | null {
  const put = /^app:subscreen:(subscreen_series_.+)$/s.exec(thread.subject);
  if (put)
    return { service: 'PLAYLIST', name: 'subscreen', identifier: put[1] };
  const m = /^(DOCUMENT|PLAYLIST):[^\n]+\n([^\n]+)$/.exec(thread.subject);
  return m && { service: m[1], name: thread.publisher, identifier: m[2] };
}

/**
 * A comment in the app it was written in: in Torq the comment, in Subscreen the movie or series it
 * is about, in SubWire the episode. Null for an app whose addresses are not known, and where that
 * app has no page of what the comment is about.
 */
export function commentTarget(
  c: Resource & { app?: string | null },
  thread?: Thread | null
): SourceTarget | null {
  const app = c.app?.trim().toLowerCase();
  if (app === 'torq')
    return sourceTarget({
      source: 'torq',
      name: c.name,
      identifier: c.identifier,
    });
  const about = thread && aboutOf(thread);
  if (!about) return null;
  if (app === 'subscreen' && thread.screen)
    return sourceTarget({ source: 'subscreen', ...about });
  if (app === 'subwire' && isSubwireEpisode(about.identifier))
    return sourceTarget({ source: 'subwire', ...about });
  return null;
}

/**
 * The web address of a Q-App or website outside of Hub and GO, where nothing opens a `qortal://`
 * link: on a public gateway its own page of that app, and the same on a node's page in a plain
 * browser (`alone`: no other page around this one). Null where the host opens it. `context` is what
 * Core says about the page (`_qdnContext`).
 */
export function webAddress(
  link: string,
  context: string | undefined,
  alone: boolean
): string | null {
  const m =
    /^qortal:\/\/(APP|WEBSITE)\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/is.exec(
      link
    );
  if (!m || !(context === 'gateway' || (context === 'render' && alone)))
    return null;
  const [, service, name, path, query = '', hash = ''] = m;
  try {
    if ([name, ...path.split('/')].some((p) => badPart(decodeURIComponent(p))))
      return null;
  } catch {
    return null; // a stray % in the link
  }
  // A node knows its services in capitals only.
  const app = `/${service.toUpperCase()}/${name}`;
  if (context === 'render') return `/render${app}${path}${query}${hash}`;
  // A gateway reads which of the app's resources is meant (a widget) from the path only.
  const { identifier, rest } = takeIdentifier(query);
  if (badPart(identifier)) return null;
  return `${app}${identifier && `/${encoded(identifier)}`}${path}${rest}${hash}`;
}

/** Takes `identifier=` out of a query; '' for none, and for the app itself ("default"). */
function takeIdentifier(query: string): { identifier: string; rest: string } {
  const said = new URLSearchParams(query).get('identifier') ?? '';
  const rest = query
    .slice(1)
    .split('&')
    .filter((part) => part && !/^identifier(=|$)/.test(part))
    .join('&');
  return {
    identifier: said === 'default' ? '' : said,
    rest: rest && `?${rest}`,
  };
}
