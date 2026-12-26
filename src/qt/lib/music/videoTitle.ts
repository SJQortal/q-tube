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

/** The same without brackets, before the song or after it. */
const SAID = '(?:official|lyrics?|music|video|audio|clip|visuali[sz]er|hd|4k)';
const SAID_FIRST =
  /^(?:official|original) (?:(?:music |lyric )?video|audio)\b[\s:–—-]*/i;
const SAID_LAST = new RegExp(
  `[\\s_]+(?:${SAID}\\s+)*(?:official\\s+)?(?:(?:music|lyrics?|official)\\s+(?:video|audio)|lyrics)$`,
  'i'
);

/** Artist, then the sign after it: a dash with spaces around it, a colon, or the song in quotes. */
const ARTIST = /^(.{2,60}?)\s*(?:\s[-–—~]\s|:\s|\s(?=["“”„«]))/u;

export interface VideoTitle {
  /** Null when the title is not written like that. */
  artist: string | null;
  title: string;
}

/** The title without what every video says of itself, and its artist apart. `channel`: who published it. */
export function splitVideoTitle(text: string, channel?: string): VideoTitle {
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
  if (end && isNoise(end[1])) t = t.slice(0, end.index);
  t = t.replace(SAID_FIRST, '').replace(SAID_LAST, '').trim();
  // The channel's own name after the song.
  if (channel && t.toLowerCase().endsWith(` ${channel.toLowerCase()}`)) {
    const song = t.slice(0, -channel.length).trim();
    if (!/[-–—~|:&,]$|\b(?:by|with|and|x|vs|ft|feat)\.?$/i.test(song)) t = song;
  }
  if (!t) t = whole;
  const m = ARTIST.exec(t);
  const artist = m?.[1].replace(/^(?:\d{1,3}[.)]|0\d)\s+/, '').trim();
  const title = m ? t.slice(m[0].length).trim() : '';
  if (
    !artist ||
    !title ||
    /["“”„«]/.test(artist) ||
    /\b(?:mix|(?:19|20)\d\d)\b/i.test(artist) ||
    artistKey(artist).length < 2
  )
    return { artist: null, title: t };
  // The other way round: "Song - Artist", on the artist's own channel.
  return channel && artistKey(title) === artistKey(channel)
    ? { artist: title, title: artist }
    : { artist, title };
}

/** The artist a title names, as its key. */
export function artistOfTitle(title: string, channel?: string): string | null {
  const { artist } = splitVideoTitle(title, channel);
  return artist && artistKey(artist);
}
