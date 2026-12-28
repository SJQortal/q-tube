// The songs of Ear-Bump and Q-Music, and Q-Share's shares filed under Music, from what the node
// lists. A row that is broken, deleted or no music is left out, and never breaks the list. Pure, so
// it can be tested on its own.
import type { SearchRow } from '../core';
import { sourceLabel } from '../sources/links.ts';
import {
  isMusicGenre,
  isSpeechGenre,
  qshareGenre,
  readMusicGenres,
} from './genres.ts';
import { albumKey, fileKey, stampOf } from './keys.ts';
import {
  cleanArtist,
  cleanTitle,
  decoded,
  folded,
  isAudioName,
  isTalk,
  line,
  nameOfFile,
  titleOfId,
  withoutNumber,
} from './text.ts';
import type {
  Album,
  AlbumTracks,
  MusicFile,
  Song,
  SongSource,
} from './types.ts';

export const EARBUMP_PREFIX = 'earbump_song_';
export const QMUSIC_PREFIX = 'enjoymusic_song_';
export const QSHARE_PREFIX = 'qshare_file_';
/** Any of them in a share's description files it under Music (`sub:301`, or a second tag `cat:301`). */
export const QSHARE_MUSIC = ['sub:301', 'cat:301'];

/** Less than this is what the apps publish over a deleted song. */
const SONG_MIN = 1024;
/** A deleted share is listed with 64 bytes at most (../goneRules.ts). */
const SHARE_MIN = 64;
/** Q-Share lists titles cut after 50 letters, without the space a cut can end with. */
const TITLE_CUT = 49;
const TRACKS_MAX = 1000;
const FILES_MAX = 5000;

const ID = /^[^/\\?#%\p{Cc}]{1,64}$/u;
const isId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);
/** A registered name can hold nearly anything, but is at most 40 bytes long. */
const isName = (x: unknown): x is string =>
  typeof x === 'string' &&
  x.trim() !== '' &&
  x.length <= 40 &&
  x !== '.' &&
  x !== '..';
const isTime = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x > 0;

/** The row's own facts can be used. */
const isRow = (r: SearchRow, prefix: string): boolean =>
  Boolean(r) &&
  typeof r === 'object' &&
  isName(r.name) &&
  isId(r.identifier) &&
  r.identifier.startsWith(prefix) &&
  isTime(r.created) &&
  (r.updated == null || isTime(r.updated)) &&
  typeof r.size === 'number';

const statusOf = (r: SearchRow): string => {
  const s = (r as { status?: { status?: unknown } | string | null }).status;
  const v = s && typeof s === 'object' ? s.status : s;
  return typeof v === 'string' ? v : '';
};

const FIELDS =
  'v|rev|title|author|artist|album|genre|mood|language|notes|category|publishedDate|releaseDate|track';
const FIELD = new RegExp(`(?:^|;)(${FIELDS})=`, 'g');

/** `title=…;author=…` as both apps write it: a value can hold a ";" itself, and the end can be cut. */
export function songFields(
  description: string | null | undefined
): Record<string, string> {
  const d = String(description ?? '')
    .slice(0, 2000)
    .replace(/;([a-z]{1,13})$/i, (all, start: string) =>
      FIELDS.split('|').some((f) => f.startsWith(start)) ? '' : all
    );
  const at = [...d.matchAll(FIELD)];
  const out: Record<string, string> = {};
  at.forEach((m, i) => {
    out[m[1]] ??= decoded(
      d.slice(m.index + m[0].length, at[i + 1]?.index)
    ).trim();
  });
  return out;
}

/** The artist Ear-Bump lists a song under, read from its description the way that app does; '' for none. */
export function earbumpArtist(description: string | null | undefined): string {
  let artist = '';
  for (const field of String(description ?? '').split(';')) {
    const [key, value] = field.split('=');
    if (key.trim() === 'author' && value) artist = value.trim();
  }
  return artist;
}

/** Those who publish readings of the Bible, podcasts and sermons as music. */
const NOT_MUSIC = new Set([
  'the bible',
  'operation vineyard',
  'what on earth is happening',
  'äNDi'.toLowerCase(),
]);

/** The genres of older Ear-Bump songs (earbumpGenres.ts) by the end of their identifier. */
export function readGenreList(
  list: Readonly<Record<string, string>>
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [genre, ids] of Object.entries(list))
    for (let i = 0; i + 8 <= ids.length; i += 8)
      out.set(ids.slice(i, i + 8), genre);
  return out;
}

/** A song from its row; null when it is deleted, blocked on this node, or no song of these apps. */
export function songFromRow(
  r: SearchRow,
  source: 'earbump' | 'qmusic',
  older?: ReadonlyMap<string, string>
): Song | null {
  if (
    !isRow(r, source === 'earbump' ? EARBUMP_PREFIX : QMUSIC_PREFIX) ||
    r.size < SONG_MIN
  )
    return null;
  const status = statusOf(r);
  if (status === 'BLOCKED' || status === 'NOT_PUBLISHED') return null;
  const said = songFields(r.metadata?.description);
  const listed = decoded(line(r.metadata?.title));
  // A title is listed cut short; the description can have the whole one.
  const whole = line(said.title);
  const written =
    whole && (!listed || whole.startsWith(listed)) ? whole : listed;
  const album = line(said.album) || null;
  const named = cleanTitle(written || titleOfId(r.identifier), {
    artist: cleanArtist(said.author || said.artist),
    album,
    publisher: r.name,
  });
  if (!named.title || /^(deleted|tombstone)$/i.test(named.title)) return null;
  const known =
    source === 'earbump' ? older?.get(r.identifier.slice(-8)) : undefined;
  const genres = readMusicGenres(said.genre);
  // A genre its publisher or the list of older songs gives decides over words that a song can
  // hold too.
  const isMusic = [...genres, known].some(
    (g) => g !== 'other' && isMusicGenre(g)
  );
  const talk =
    isSpeechGenre(said.genre) ||
    (!isMusic &&
      (known === 'talk' ||
        NOT_MUSIC.has(r.name.toLowerCase()) ||
        isTalk(named.title, named.artist, album)));
  const file: MusicFile = {
    service: 'AUDIO',
    name: r.name,
    identifier: r.identifier,
  };
  const listedAs =
    source === 'earbump' ? earbumpArtist(r.metadata?.description) : '';
  return {
    ...file,
    key: fileKey(file),
    source,
    title: named.title,
    artist: named.artist,
    ...(listedAs ? { listedAs } : {}),
    album,
    ...(named.track ? { track: named.track } : {}),
    genres: genres.length ? genres : isMusicGenre(known) ? [known] : [],
    cover: { ...file, service: 'THUMBNAIL' },
    size: r.size,
    created: r.created,
    ...(r.updated ? { updated: r.updated } : {}),
    ...(status === 'READY' || status === 'DOWNLOADED' ? { onNode: true } : {}),
    ...(talk ? { talk: true } : {}),
    ...(written ? {} : { bare: true }),
  };
}

// ---------------------------------------------------------------- shares

/** Q-Share's codes at the start of a description, and the text after them. */
export function shareHeader(
  description: string | null | undefined
): { codes: number[]; text: string } | null {
  const m = /^((?:\*\*[a-z0-9:;]*\*\*)+)([\s\S]*)$/i.exec(
    String(description ?? '').slice(0, 4000)
  );
  if (!m) return null;
  return {
    codes: [...m[1].matchAll(/(?:cat|sub\d?):(\d+)/g)].map((x) => Number(x[1])),
    text: m[2],
  };
}

const YEAR = /\((19[2-9]\d|20[0-4]\d)\)/;

/** A share filed under Music as an album; null for everything else. */
export function albumFromRow(r: SearchRow): Album | null {
  if (
    !isRow(r, QSHARE_PREFIX) ||
    !r.identifier.endsWith('_metadata') ||
    r.size <= SHARE_MIN ||
    statusOf(r) === 'BLOCKED'
  )
    return null;
  const head = shareHeader(r.metadata?.description);
  if (!head || head.codes[0] !== 3 || !head.codes.includes(301)) return null;
  const cut = line(r.metadata?.title);
  const text = head.text.slice(0, 1000);
  // A title is listed cut after 50 letters. Many descriptions begin with the whole one.
  const first =
    cut.length >= TITLE_CUT
      ? line(/^(.*?)(?:\n|\. \d+ tracks?\b|$)/.exec(text)?.[1] ?? '')
      : '';
  const isCut = cut.length >= TITLE_CUT && first !== cut;
  const title =
    first.length > cut.length && first.startsWith(cut)
      ? first
      : (cut && (isCut ? `${cut}…` : cut)) ||
        titleOfId(
          r.identifier
            .slice(QSHARE_PREFIX.length)
            .replace(/_[^_]*_metadata$/, '')
        );
  if (!title || NOT_MUSIC.has(r.name.toLowerCase()) || isTalk(title, text))
    return null;
  const year = Number(YEAR.exec(title)?.[1]) || null;
  // "Enya - Watermark (1988)": with a year it is an artist's album, not "DJ Sets - Fisher".
  const [artist, ...rest] = title.split(/\s+[-–—]\s+/);
  const byArtist =
    year !== null && rest.length > 0 && !YEAR.test(artist)
      ? cleanArtist(artist)
      : null;
  const count = /\b(\d{1,4}) tracks?\b(?: · ([\dhm: ]{2,12}))?/.exec(text);
  const style = /\bStyle: ?(.{0,160})/.exec(text)?.[1] ?? '';
  const folder = /\bFrom ([^.\n]{1,160})\.?/.exec(text)?.[1] ?? '';
  const code = head.codes.map(qshareGenre).find((g) => g !== null);
  const told = readMusicGenres(style);
  // The folder it was in and its title say more than the code, which many leave at the first one.
  const near = readMusicGenres(
    `${folder}, ${code && !folder ? '' : title.replace(/\bthe world\b/gi, '')}`
  );
  const genres = told.length ? told : near.length ? near : code ? [code] : [];
  return {
    key: albumKey(r),
    name: r.name,
    identifier: r.identifier,
    title: byArtist ? rest.join(' - ') : title,
    artist: byArtist,
    year,
    trackCount: count ? Number(count[1]) : null,
    length: count?.[2]?.trim() || null,
    genres,
    created: r.created,
    ...(r.updated ? { updated: r.updated } : {}),
  };
}

interface ShareFile {
  filename: string;
  identifier: string;
  name: string;
  service: string;
  mimetype: string;
  size: number;
}

function shareFile(x: unknown): ShareFile | null {
  if (!x || typeof x !== 'object') return null;
  const f = x as Record<string, unknown>;
  const service = f.service ?? 'FILE';
  if (
    !isName(f.name) ||
    !isId(f.identifier) ||
    (service !== 'FILE' && service !== 'AUDIO')
  )
    return null;
  const size =
    typeof f.size === 'number' && Number.isFinite(f.size) && f.size > 0
      ? f.size
      : 0;
  return {
    filename: line(f.filename, 300),
    identifier: f.identifier,
    name: f.name,
    service,
    mimetype:
      typeof f.mimetype === 'string'
        ? f.mimetype.toLowerCase().slice(0, 80)
        : '',
    size,
  };
}

const isAudio = (f: ShareFile): boolean =>
  f.mimetype.startsWith('audio/') || isAudioName(f.filename);

/** What names the tracks of a share: "Artist - Title", or "Title - Artist". */
function artistSide(
  names: readonly string[][],
  album: string
): 'first' | 'last' | null {
  const parted = names.filter((n) => n.length > 1);
  // One dash in a long list belongs to a title.
  if (!parted.length || parted.length < names.length / 2) return null;
  const firsts = new Set(parted.map((n) => folded(n[0])));
  const lasts = new Set(parted.map((n) => folded(n[n.length - 1])));
  // The artists are the side that says the same more often.
  if (Math.abs(firsts.size - lasts.size) > parted.length / 10)
    return firsts.size < lasts.size ? 'first' : 'last';
  const about = folded(album);
  const named = (side: Set<string>) =>
    [...side].some((x) => x && about.includes(x));
  if (named(lasts) !== named(firsts)) return named(lasts) ? 'last' : 'first';
  // Their names are shorter than titles.
  const letters = (side: Set<string>) => [...side].join('').length;
  return letters(lasts) < letters(firsts) ? 'last' : 'first';
}

/** The tracks and the cover in a share's document; null when it is none. */
export function albumTracks(doc: unknown, album: Album): AlbumTracks | null {
  const d = doc as {
    title?: unknown;
    files?: unknown;
    thumbnail?: unknown;
    fullDescription?: unknown;
  } | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.files)) return null;
  const files = d.files.slice(0, FILES_MAX).map(shareFile);
  const seen = new Set<string>();
  const audio = files
    .filter(
      (f): f is ShareFile =>
        f !== null &&
        isAudio(f) &&
        !seen.has(fileKey(f)) &&
        Boolean(seen.add(fileKey(f)))
    )
    .slice(0, TRACKS_MAX);
  const picture = files.find(
    (f) => f?.mimetype.startsWith('image/') && f.size < 5_000_000
  );
  const thumb = d.thumbnail as Partial<MusicFile> | null | undefined;
  const cover: MusicFile | null =
    thumb &&
    typeof thumb === 'object' &&
    isName(thumb.name) &&
    isId(thumb.identifier) &&
    thumb.service === 'THUMBNAIL'
      ? {
          service: thumb.service,
          name: thumb.name,
          identifier: thumb.identifier,
        }
      : picture
        ? {
            service: picture.service,
            name: picture.name,
            identifier: picture.identifier,
          }
        : null;
  const said = line(d.title) || album.title;
  const title =
    album.title.endsWith('…') && said.startsWith(album.title.slice(0, -1))
      ? said
      : album.title;
  // The numbers of the tracks are there when most of them begin with one.
  const names = audio.map((f) => nameOfFile(f.filename));
  const counted =
    names.filter((n) => /^\d{1,3}[\s.)\-–_]/.test(n)).length >
      names.length * 0.6 && names.length > 1;
  const read = names.map((n) => withoutNumber(n, counted));
  const parts = read.map((n) => n.title.split(/\s+[-–—~]\s+/).filter(Boolean));
  const side = artistSide(parts, `${album.artist ?? ''} ${title}`);
  const tracks = audio.map((f, i): Song => {
    let name = read[i].title;
    let artist = album.artist;
    const p = parts[i];
    if (side && p.length > 1) {
      // ("Various Artists" is no artist, and no part of the title.)
      artist = cleanArtist(side === 'first' ? p[0] : p[p.length - 1]);
      name = (side === 'first' ? p.slice(1) : p.slice(0, -1)).join(' - ');
    }
    const file: MusicFile = {
      service: f.service,
      name: f.name,
      identifier: f.identifier,
    };
    return {
      ...file,
      key: fileKey(file),
      source: 'qshare',
      // A share of one file is named by its publisher; the file often is not.
      title: (audio.length === 1 && !side ? title : name) || `Track ${i + 1}`,
      artist,
      album: title,
      albumKey: album.key,
      // By their places when only some have a number: the two do not mix.
      track: (counted ? read[i].track : undefined) ?? i + 1,
      genres: album.genres,
      cover,
      size: f.size,
      created: album.created,
    };
  });
  return {
    stamp: stampOf(album),
    title,
    tracks,
    cover,
    description: String(d.fullDescription ?? '').slice(0, 5000),
    others: files.length - audio.length - (picture ? 1 : 0),
  };
}

export const SOURCE_NAMES: Record<SongSource, string> = {
  earbump: sourceLabel('earbump'),
  qmusic: sourceLabel('qmusic'),
  qshare: sourceLabel('qshare'),
  qtube: 'Q-Tube',
};
