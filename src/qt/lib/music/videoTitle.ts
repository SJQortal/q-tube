// The title of a music video: "Artist - Song (Official Video)" as its artist and its song. Pure, so
// it can be tested on its own.
import { artistKey, folded, line } from './text.ts';

/** Words that say only that it is a video, in brackets or at the end of a title. */
const NOISE = new Set(
  'official officiel oficial oficjalny offizielles music musique video videoclip videoclipe clip teledysk audio lyric lyrics visualizer visualiser hd hq uhd 4k 8k 1080p 720p full the in original'.split(
    ' '
  )
);
const isNoise = (text: string): boolean => {
  const words = folded(text).split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => NOISE.has(w));
};
/** One of them alone can be the song: "John Miles - Music". */
const isSong = (text: string): boolean =>
  /^(?:music|video|audio|clip|original|full|the|in)$/i.test(text.trim());

/** The same without brackets, before the song or after it. */
const SAID = '(?:official|lyrics?|music|video|audio|clip|visuali[sz]er|hd|4k)';
const SAID_FIRST =
  /^(?:official|original) (?:(?:music |lyric )?video|audio)\b[\s:–—-]*/i;
const SAID_LAST = new RegExp(
  `[\\s_]+(?:${SAID}\\s+)*(?:official\\s+)?(?:(?:music|lyrics?|official)\\s+(?:video|audio)|lyrics)$`,
  'i'
);

/** Artist, then the sign after it: a dash with spaces around it, or the song in quotes. */
const ARTIST = /^(.{2,60}?)\s*(?:\s[-–—~]\s|\s(?=["“”„«]))/u;
/** A colon stands after other things more often. */
const NAMED = /^([^:]{2,60}):\s/u;
/** What comes before the artist: "PREMIERE: Artist - Song". */
const BEFORE =
  /^(?:\d{1,3}[.)]\s+|0\d\s+|(?:world )?(?:premiere|exclusive|flashback|live|new)\s*[:|]\s*)/i;
/** Of a playlist or a year, and no artist (but Little Mix and The 1975). */
const NO_ARTIST = /(?<!\blittle )\bmix\b|(?<!^the )\b(?:19|20)\d\d\b/i;

export interface VideoTitle {
  /** Null when the title is not written like that. */
  artist: string | null;
  title: string;
}

/**
 * The title without what every video says of itself, and its artist apart. `channel`: who published
 * it. `knows`: whether there is an artist of this key; it tells "Song - Artist" from "Artist - Song".
 */
export function splitVideoTitle(
  text: string,
  channel?: string,
  knows: (artist: string) => boolean = () => false
): VideoTitle {
  // Letters made to look bold or wide are the plain ones here.
  const whole = line(text, 200).replace(
    /[\u{1d400}-\u{1d7ff}\uff01-\uff5e]+/gu,
    (letters) => letters.normalize('NFKC')
  );
  let t = whole
    .replace(/\s*[([]([^()[\]]{1,60})[)\]]/g, (part, inside: string) =>
      isNoise(inside) ? '' : part
    )
    // The node lists only the beginning of a long title.
    .replace(/\s*[([]official[^()[\]]*$/i, '')
    .trim();
  const end = /\s+[-–—|]\s+([^-–—|]+)$/.exec(t);
  if (
    end &&
    isNoise(end[1]) &&
    (!isSong(end[1]) || ARTIST.test(t.slice(0, end.index)))
  )
    t = t.slice(0, end.index);
  t = t.replace(SAID_FIRST, '').replace(SAID_LAST, '').trim();
  // The channel's own name after the song.
  if (channel && t.toLowerCase().endsWith(` ${channel.toLowerCase()}`)) {
    const song = t.slice(0, -channel.length).trim();
    if (!/[-–—~|:&,]$|\b(?:by|with|and|x|vs|ft|feat)\.?$/i.test(song)) t = song;
  }
  if (!t) t = whole;
  const named = NAMED.exec(t);
  const m = named && knows(artistKey(named[1])) ? named : ARTIST.exec(t);
  const artist = m?.[1].replace(BEFORE, '').trim();
  const title = m ? t.slice(m[0].length).trim() : '';
  if (
    !artist ||
    !title ||
    /["“”„«]/.test(artist) ||
    NO_ARTIST.test(artist) ||
    artistKey(artist).length < 2
  )
    return { artist: null, title: t };
  // The other way round: "Song - by Artist", or "Song - Artist" on the artist's own channel.
  if (/^by \S/.test(title))
    return { artist: title.slice(3).trim(), title: artist };
  if (
    channel &&
    artistKey(title) ===
      artistKey(channel.replace(/\s*(?:official|vevo|- topic)$/i, ''))
  )
    return { artist: title, title: artist };
  // "Song - Artist (Live)". (A short name can be a song as well: "Heart", "Boston".)
  const [, last, rest] = /^([^([]+?)\s*((?:[([].*)?)$/.exec(title) ?? [];
  const key = last ? artistKey(last) : '';
  if (/.{8}| /.test(key) && knows(key) && !knows(artistKey(artist)))
    return { artist: last, title: rest ? `${artist} ${rest}` : artist };
  return { artist, title };
}

/** The artist a title names, as its key. */
export function artistOfTitle(
  title: string,
  channel?: string,
  knows?: (artist: string) => boolean
): string | null {
  const { artist } = splitVideoTitle(title, channel, knows);
  return artist && artistKey(artist);
}
