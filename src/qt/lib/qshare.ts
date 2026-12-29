// What Q-Tube publishes for Q-Share (qortal://APP/Q-Share): shares, and the collections they are
// in. Everything here follows Q-Share's own format, so what is published from Q-Tube opens, plays
// and can be edited there, as if it was shared with Q-Share itself.
//
// A share is up to three kinds of QDN resources of one name:
//   FILE      qshare_file_<slug>_<id>            one for each file
//   THUMBNAIL qshare_thumb_<slug>_<id>           its picture, when it has one
//   DOCUMENT  qshare_file_<slug>_<id>_metadata   title, text, category, and which files it has
// Its files can also be ones that are on QDN already: a video on Q-Tube is not sent a second time.
//
// A collection is one DOCUMENT, qshare_collection_<slug>_<id>, that lists shares by name and
// identifier. What this app does not know in one stays as it is.
//
// Plain data and functions (no page, no node): scripts/test-qshare.mjs.
import type { VideoKind } from './genres.ts';

export const SHARE_BASE = 'qshare_file_';
export const SHARE_THUMB_BASE = 'qshare_thumb_';
export const COLLECTION_BASE = 'qshare_collection_';
export const SHARE_END = '_metadata';

/** Q-Share's own limits. */
export const SHARE_TITLE_MAX = 180;
export const SHARE_FILES_MAX = 300;
export const COLLECTION_TITLE_MAX = 50;
const SLUG_MAX = 30;
const QDN_TITLE_MAX = 50;
const QDN_TEXT_MAX = 150;

// ---------------------------------------------------------------- identifiers

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const MIXED = `${LETTERS}ABCDEFGHIJKLMNOPQRSTUVWXYZ`;

function draw(from: string, length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => from[b % from.length]).join('');
}

/** The random end of a share's identifiers. */
export const shareId = (): string => draw(MIXED, 6);
/** That of a collection's: small letters and numbers. */
export const collectionId = (): string => draw(LETTERS, 6);

/** The part of a share's identifiers that comes from its title. */
export function shareSlug(title: string): string {
  const slug = title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
    .toLowerCase()
    .slice(0, SLUG_MAX);
  return /[a-z0-9]/.test(slug) ? slug : 'share';
}

export function collectionIdentifier(title: string, id = collectionId()): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, '');
  return `${COLLECTION_BASE}${slug || 'collection'}_${id}`;
}

// ---------------------------------------------------------------- how a share is filed

/** Q-Share's category, the one within it and the one within that, by their numbers ('' for none). */
export interface ShareFiling {
  category: string;
  subcategory: string;
  subcategory2: string;
}

const AUDIO = '3';
const VIDEO = '4';
const IN_MUSIC = '301';
const IN_PODCASTS = '302';
const IN_INTERVIEWS = '315';

/** Q-Tube's kinds of music (lib/genres.ts) as Q-Share's. */
const MUSIC_KINDS: Readonly<Record<number, number>> = {
  301: 30102,
  302: 30101,
  303: 30112,
  304: 30116,
  305: 30115,
  306: 30105,
  307: 30105,
  308: 30105,
  309: 30105,
  310: 30105,
  311: 30107,
  312: 30109,
  313: 30199,
  314: 30104,
  315: 30108,
  316: 30103,
  317: 30106,
  318: 30111,
  319: 30110,
  320: 30114,
  321: 30113,
  322: 30199,
  323: 30119,
  324: 30117,
  399: 30199,
};

/** Q-Share's kinds of videos have the numbers of Q-Tube's old categories, from 400 on. */
const VIDEO_KINDS: ReadonlySet<number> = new Set([
  4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 99,
]);

/**
 * How a share is filed. `category` and `genres` are Q-Tube's; `sound`: it has songs or other audio
 * files. Only those go under Music there: Q-Tube lists the shares in it as albums.
 */
export function shareFiling(
  kind: VideoKind,
  filed: { category: number | null; genres?: readonly number[] | null },
  o: { sound: boolean; interview?: boolean }
): ShareFiling {
  if (kind === 'podcast')
    return {
      category: AUDIO,
      subcategory: o.interview ? IN_INTERVIEWS : IN_PODCASTS,
      subcategory2: '',
    };
  if (kind === 'music' && o.sound) {
    const known = (filed.genres ?? []).find((g) => MUSIC_KINDS[g]);
    return {
      category: AUDIO,
      subcategory: IN_MUSIC,
      subcategory2: known ? String(MUSIC_KINDS[known]) : '',
    };
  }
  if (o.sound) return { category: AUDIO, subcategory: '', subcategory2: '' };
  const c = filed.category ?? 0;
  return {
    category: VIDEO,
    subcategory: VIDEO_KINDS.has(c) ? String(400 + c) : '',
    subcategory2: '',
  };
}

export const isAlbumFiling = (f: ShareFiling): boolean =>
  f.category === AUDIO && f.subcategory === IN_MUSIC;

/** What a share's QDN description begins with: lists are made from it. */
const filingText = (f: ShareFiling): string =>
  '**' +
  [
    `cat:${f.category}`,
    f.subcategory && `sub:${f.subcategory}`,
    f.subcategory2 && `sub2:${f.subcategory2}`,
  ]
    .filter(Boolean)
    .join(';') +
  '**';

// ---------------------------------------------------------------- what an album says of itself

/** "48m" or "1h 12m". */
function lengthText(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/**
 * The line that Music reads an album's number of tracks, length and kinds of music from
 * (lib/music/parse.ts), in English as all that is published. A title too long for the list, which
 * cuts it, stands before it.
 */
export function albumText(a: {
  title: string;
  tracks: number;
  /** Seconds. */
  duration: number;
  /** In English. */
  styles: readonly string[];
}): string {
  return [
    a.title.length > QDN_TITLE_MAX ? a.title : '',
    `${a.tracks} ${a.tracks === 1 ? 'track' : 'tracks'} · ${lengthText(a.duration)}`,
    a.styles.length ? `Style: ${a.styles.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('. ');
}

// ---------------------------------------------------------------- a share

/** A file as a share's document has it. */
export interface ShareFileRef {
  filename: string;
  identifier: string;
  name: string;
  service: 'FILE' | 'VIDEO';
  mimetype: string;
  size: number;
}

export type ShareFile =
  /** To be sent with the share. */
  | { file: File; filename: string }
  /** On QDN by the time the share is published. */
  | { ref: ShareFileRef };

export interface ShareInput {
  name: string;
  title: string;
  /** Plain text. */
  text: string;
  /** The same as Q-Share's editor stores it. */
  html: string;
  filing: ShareFiling;
  files: readonly ShareFile[];
  /** WebP or JPEG, at most 200 KB. */
  thumb?: File | null;
  /** Random parts; replaceable, to compare a share with one of Q-Share's own. */
  id?: () => string;
}

export interface ShareResource {
  action: 'PUBLISH_QDN_RESOURCE';
  name: string;
  service: 'FILE' | 'THUMBNAIL' | 'DOCUMENT';
  identifier: string;
  title: string;
  description: string;
  tag1: string;
  filename: string;
  file?: File;
  data64?: string;
}

export interface BuiltShare {
  /** The document's: what a collection and a link name. */
  identifier: string;
  title: string;
  /** In the order they are sent: the files, the picture, then the document. */
  files: ShareResource[];
  thumb: ShareResource | null;
  /** Without its data: that is `body`. */
  document: ShareResource;
  body: Record<string, unknown>;
}

/** A name for a file: nothing that no computer takes, and none of what Q-Share takes out. */
export const cleanFileName = (name: string): string =>
  name
    .replace(/[\p{Cc}/\\<>:"|?*]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function buildShare(input: ShareInput): BuiltShare {
  const { name, filing, files, thumb } = input;
  const id = input.id ?? shareId;
  const title = input.title.slice(0, SHARE_TITLE_MAX);
  const slug = shareSlug(title);
  // One line, and the start of it only: the whole text is in `html`.
  const text = input.text.replace(/\s+/g, ' ').trim().slice(0, QDN_TEXT_MAX);
  const about = {
    action: 'PUBLISH_QDN_RESOURCE' as const,
    name,
    title: title.slice(0, QDN_TITLE_MAX),
    description: filingText(filing) + text,
  };
  const used = new Set<string>();
  const drawn = (base: string): string => {
    for (;;) {
      const identifier = `${base}${slug}_${id()}`;
      if (used.has(identifier)) continue;
      used.add(identifier);
      return identifier;
    }
  };
  const sent: ShareResource[] = [];
  const refs = files.slice(0, SHARE_FILES_MAX).map((f): ShareFileRef => {
    if ('ref' in f) return f.ref;
    const identifier = drawn(SHARE_BASE);
    const { file, filename } = f;
    sent.push({
      ...about,
      service: 'FILE',
      identifier,
      filename: filename.replace(/['\r\n]+/g, ''),
      tag1: SHARE_BASE,
      file,
    });
    return {
      filename,
      identifier,
      name,
      service: 'FILE',
      mimetype: file.type,
      size: file.size,
    };
  });
  const own = id();
  const identifier = `${SHARE_BASE}${slug}_${own}${SHARE_END}`;
  const picture: ShareResource | null = thumb
    ? {
        ...about,
        service: 'THUMBNAIL',
        identifier: drawn(SHARE_THUMB_BASE),
        filename: thumb.name,
        tag1: SHARE_THUMB_BASE,
        file: thumb,
      }
    : null;
  return {
    identifier,
    title,
    files: sent,
    thumb: picture,
    document: {
      ...about,
      service: 'DOCUMENT',
      identifier,
      filename: 'video_metadata.json',
      tag1: SHARE_BASE,
    },
    body: {
      title,
      version: 1,
      fullDescription: text,
      htmlDescription: input.html,
      commentsId: `${SHARE_BASE}_cm_${own}`,
      ...filing,
      files: refs,
      ...(picture
        ? {
            thumbnail: {
              service: 'THUMBNAIL',
              name,
              identifier: picture.identifier,
            },
          }
        : {}),
    },
  };
}

// ---------------------------------------------------------------- collections

/** The looks a collection can open in, there. */
export type CollectionSpace = 'music' | 'cinema';

interface CollectionItem {
  name: string;
  identifier: string;
}

export type CollectionBody = Record<string, unknown> & {
  title: string;
  items: unknown[];
};

const isBody = (x: unknown): x is CollectionBody =>
  Boolean(x) &&
  typeof x === 'object' &&
  typeof (x as CollectionBody).title === 'string' &&
  Array.isArray((x as CollectionBody).items);

/** A collection's document as it was read; null when it is none, or its owner deleted it. */
export function readCollection(doc: unknown): CollectionBody | null {
  return isBody(doc) && doc.deleted !== true ? doc : null;
}

export function newCollection(c: {
  title: string;
  space: CollectionSpace | null;
  now: number;
}): CollectionBody {
  return {
    version: 1,
    title: c.title.trim().slice(0, COLLECTION_TITLE_MAX),
    description: '',
    items: [],
    created: c.now,
    updated: c.now,
    ...(c.space ? { space: c.space } : {}),
  };
}

const sameItem = (a: unknown, b: CollectionItem): boolean => {
  const x = a as Partial<CollectionItem> | null;
  return x?.name === b.name && x.identifier === b.identifier;
};

/** The collection with these shares at its end; all the rest of it as it is. */
export function withShares(
  body: CollectionBody,
  shares: readonly CollectionItem[],
  now: number
): CollectionBody {
  const added = shares
    .filter((s) => !body.items.some((x) => sameItem(x, s)))
    .map(({ name, identifier }) => ({ name, identifier }));
  return { ...body, items: [...body.items, ...added], updated: now };
}

/** Whether all of these are in it. */
export const hasShares = (
  body: CollectionBody,
  shares: readonly CollectionItem[]
): boolean => shares.every((s) => body.items.some((x) => sameItem(x, s)));

/**
 * The document that publishes a collection, without its data. `description` is the one QDN lists of
 * it now: it can end with marks by which Q-Share tells others that a share of theirs is in it.
 */
export function collectionDocument(c: {
  name: string;
  identifier: string;
  body: CollectionBody;
  description?: string | null;
}): ShareResource {
  const text = c.description ?? c.body.description;
  return {
    action: 'PUBLISH_QDN_RESOURCE',
    name: c.name,
    service: 'DOCUMENT',
    identifier: c.identifier,
    title: c.body.title.slice(0, COLLECTION_TITLE_MAX),
    description: typeof text === 'string' ? text : '',
    tag1: COLLECTION_BASE,
    filename: 'collection.json',
  };
}
