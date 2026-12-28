// The words of a song that is published as a video: the title its file's tags give it, and what the card
// says that is its picture while it has no cover. Pure, so it can be tested on its own.
import { artistKey, cleanArtist, line } from '../../lib/music/text.ts';
import { splitVideoTitle } from '../../lib/music/videoTitle.ts';

/** "Artist - Title", the form Music reads (lib/music/videoTitle.ts); null when the file has no title. */
export function titleFromTags(tags: {
  title: string | null;
  artist: string | null;
}): string | null {
  const title = line(tags.title);
  if (!title) return null;
  const artist = cleanArtist(tags.artist);
  // Some titles have the artist in them already.
  const said = splitVideoTitle(title).artist;
  return !artist || (said && artistKey(said) === artistKey(artist))
    ? title
    : `${artist} - ${title}`;
}

/** What a title says, as Music shows it. */
export function songWords(typed: string): { title: string; artist: string } {
  const { artist, title } = splitVideoTitle(typed);
  return { title, artist: artist ?? '' };
}
