// A song is published as an ordinary video, so every Q-Tube and every other app plays it: its cover is
// the picture all the way through (songVideo.ts makes the file). The video is made when Publish is
// pressed: the cover and the title are chosen then.
import { useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.ts';
import { MAX_VIDEO_BYTES } from '../../lib/publishVideo';
import type { Item, SongItem } from './items';
import { openVideo, stillPictures } from './media';
import { songWords } from './songTitle.ts';
import { makeSongVideo, songPicture } from './songVideo';

/** While a title is typed, the card with it is drawn again only after this pause. */
const TYPING_MS = 250;

/** The words in the picture: only the card that is drawn for a song without a cover has any. */
const wordsOf = ({ title, cover }: Item) =>
  cover ? { title: '', artist: '' } : songWords(title);

/** What is drawn: the picture in the file itself, not the thumbnail made of it. */
const coverOf = ({ cover, ownCover, song }: Item) =>
  cover && cover === ownCover ? (song?.cover ?? cover) : cover;

/** The picture a song's video will have, as an image. Null for a video, and until it is drawn. */
export function useSongPicture(item: Item): string | null {
  const [picture, setPicture] = useState<string | null>(null);
  const isSong = item.song !== null;
  const cover = coverOf(item);
  const { title, artist } = wordsOf(item);
  const drawn = useRef(false);
  useEffect(() => {
    if (!isSong) return;
    let on = true;
    const timer = window.setTimeout(
      async () => {
        const next = await songPicture(cover, { title, artist })
          .then((canvas) => stillPictures(canvas).cover)
          .catch(() => null);
        if (!on) return;
        drawn.current = true;
        setPicture(next);
      },
      drawn.current && !cover ? TYPING_MS : 0
    );
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [isSong, cover, title, artist]);
  return isSong ? picture : null;
}

/** A song as it is published. */
export interface SongVideo {
  file: File;
  cover: string;
  extracts: string[];
  /** Seconds. */
  duration: number;
}

/**
 * The videos that were made, by the picked file: a publish that was declined or stopped does not make
 * them again, unless the picture or the title is another one now (`look`). They go when the picked
 * file does.
 */
const made = new WeakMap<File, SongVideo & { look: string }>();

/** The video of a song. Rejects with a translated message, or an AbortError when `signal` stopped it. */
export async function songVideo(
  item: SongItem,
  o: { signal: AbortSignal; onProgress: (done: number) => void }
): Promise<SongVideo> {
  // The file says of itself what its title says. The song's own tags can hold what was taken out of
  // the title on purpose: a voice memo has the street it was recorded in as its name.
  const says = { ...songWords(item.title), album: null };
  const look = `${says.artist}\n${says.title}\n${item.cover ?? ''}`;
  const before = made.get(item.file);
  if (before?.look === look) return before;
  // Not two of them at once: a long mix takes a lot of room.
  made.delete(item.file);
  const picture = await songPicture(coverOf(item), wordsOf(item));
  const file = await makeSongVideo(
    item.file,
    { ...item.song, ...says },
    picture,
    o
  );
  if (file.size > MAX_VIDEO_BYTES)
    throw new Error(
      t('It would be larger than 2 GB, the most QDN takes in one file.')
    );
  // Its own length, and a look at whether it plays before anybody pays for it.
  const { duration, close } = await openVideo(file, o.signal).catch((e) => {
    throw o.signal.aborted ? e : new Error(t('The video that was made does not play in this browser.'));
  });
  close();
  const { cover, extract } = stillPictures(picture);
  // One hover picture: without any, older Q-Tube shows "deleted video" under the pointer.
  const now = { file, cover, extracts: [extract], duration, look };
  made.set(item.file, now);
  return now;
}
