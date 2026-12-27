// What SubWire publishes, as far as it is shown here: the episodes that everybody can listen to or
// watch. An episode is a DOCUMENT with its show notes and its cover, and one file: a video, which
// SubWire publishes the way Q-Tube does (so it is one of Q-Tube's videos, too), or only sound.
// Pure, so it can be tested on its own (scripts/test-subwire.mjs).
import { sha256 } from '../sha256.ts';
import { plainMarkdown } from './markdown.ts';

/** What an item from there has as its `source`. */
export const SUBWIRE = 'subwire' as const;

// SubWire makes its ids with a hash, of a salt that is public in its code. All of its public
// episodes begin with the same three parts; those for a group have others, and are never asked for.
const SALT = '0drEPfUciLNhQZF9NFBg6RLnwcff/g3Ic7mm3VrIJKw=';
export const SUBWIRE_EPISODES = '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-';
/** What SubWire's sound files (AUDIO) begin with. */
export const SUBWIRE_SOUNDS = '7l1NGsWiY0SgPb-';
const SOUND_ID = /^7l1NGsWiY0SgPb-(.{6})-FLtUYOl~iwQaY2-/;

/** The first characters of SubWire's hash of a text. */
export function subwireHash(text: string, length: number): string {
  const bytes = sha256(SALT + text);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '.')
    .replace(/\//g, '~')
    .replace(/=/g, '')
    .slice(0, length);
}

/**
 * The id of an episode. An item that has it as its `metadataId` is an episode of only sound: one
 * with a video is listed as that video.
 */
export const isSubwireEpisode = (id: string): boolean =>
  id.startsWith(SUBWIRE_EPISODES);

/** What a video is listed by, from either of its ids. (An episode of only sound has one.) */
export const listedBy = (id: string): string =>
  id.endsWith('_metadata') || isSubwireEpisode(id) ? id : `${id}_metadata`;

/** Which episode a sound file is of (episodeMark), by its id; null for another file. */
export const soundMark = (id: string): string | null =>
  SOUND_ID.exec(id)?.[1] ?? null;
export const episodeMark = (episodeId: string): string =>
  subwireHash(episodeId, 6);

/** The address of an episode in SubWire. */
export const subwireLink = (name: string, identifier: string): string =>
  `qortal://APP/SubWire/publication/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`;

export interface SubwireEpisode {
  title: string;
  /** The line under the title. */
  subtitle: string;
  /** The show notes, without their Markdown. */
  notes: string;
  /** A data: URL. */
  cover: string | null;
  /** The listing of its file, a DOCUMENT of the same publisher. */
  media: { identifier: string; mimeType: string; sound: boolean };
}

/** Pictures by how their base64 begins: SubWire keeps a cover without its type. */
const PICTURES: readonly [begins: string, type: string][] = [
  ['UklGR', 'webp'],
  ['/9j/', 'jpeg'],
  ['iVBOR', 'png'],
  ['R0lGO', 'gif'],
];
function coverOf(src: unknown): string | null {
  if (typeof src !== 'string') return null;
  const data = src.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
  const type = PICTURES.find(([begins]) => data.startsWith(begins))?.[1];
  return type ? `data:image/${type};base64,${data}` : null;
}

const textOf = (x: unknown): string => (typeof x === 'string' ? x.trim() : '');

/** Reads the document of an episode. Null for one that is not public, or that has nothing to play. */
export function readSubwireEpisode(
  doc: unknown,
  name: string
): SubwireEpisode | null {
  if (!doc || typeof doc !== 'object') return null;
  const d = doc as Record<string, unknown>;
  if (d.type !== 'episode' || d.published === false) return null;
  if (d.groupId || d.encryptedContent || d.isEncrypted) return null;
  const file = (Array.isArray(d.media) ? d.media[0] : null) as Record<
    string,
    unknown
  > | null;
  const identifier = textOf(file?.identifier);
  const mimeType = textOf(file?.mimeType).toLowerCase();
  // (Nobody makes an episode of what somebody else published.)
  if (
    !identifier ||
    file?.key ||
    textOf(file?.name).toLowerCase() !== name.toLowerCase()
  )
    return null;
  return {
    title: textOf(d.title),
    subtitle: textOf(d.subtitle),
    notes: plainMarkdown(textOf(d.content)),
    cover: coverOf((d.coverImage as { src?: unknown } | null)?.src),
    media: { identifier, mimeType, sound: mimeType.startsWith('audio/') },
  };
}

/** Letters and digits only: two texts that say the same. */
const letters = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** What the show notes say that the description of the video does not; '' for nothing. */
export function notesBeside(notes: string, description: string): string {
  const [a, b] = [letters(notes), letters(description)];
  return a && !b.includes(a) ? notes : '';
}
