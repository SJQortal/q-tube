// The wait for a song in the words of the music player. Pure, so it can be tested on its own.
import { num } from '../format.ts';
import { t, tc, tn } from '../i18n.ts';
import {
  isLastOne,
  startsFrom,
  timeText,
  type StartWait,
  type WaitFor,
} from '../startWait.ts';

/** What a song needs beyond the place where it goes on: a few seconds are less than a piece (512 KB). */
const BEYOND = 2;

/** A song that is to go on at this second waits for the pieces up to there, not only for its first ones. */
export const songFrom = (time: number, duration: number): WaitFor => ({
  from: startsFrom({ startAt: time, length: duration }),
  beyond: BEYOND,
});

export interface SongWait {
  text: string;
  /** For screen readers, which would read out every second otherwise. */
  spoken: string;
}

/** `heard`: a part of the song was played already. */
export function songWait(w: StartWait, heard: boolean): SongWait {
  const say = (text: string, spoken = text) => ({ text, spoken });
  const getting = heard
    ? t('Getting more of this song…')
    : t('Getting this song…');
  switch (w.phase) {
    case 'connect':
      return say(getting);
    case 'search':
      return say(
        w.unusual
          ? t('Still looking for this song…')
          : t('Looking for this song…')
      );
    case 'stuck':
      return say(
        w.unusual
          ? t('Some pieces are missing on the network…')
          : tc('of a file', 'Waiting for more pieces…')
      );
    case 'build':
      return say(t('Preparing this song…'));
    case 'fetch':
      if (!w.percent) return say(getting);
      return say(
        heard
          ? t('Getting more of this song… {percent}%', { percent: w.percent })
          : t('Getting this song… {percent}%', { percent: w.percent }),
        getting
      );
    case 'ready':
      return say(heard ? getting : tc('a video or song', 'Starting…'));
    default: {
      if (w.seconds == null && w.have != null && w.need != null) {
        if (w.almost)
          return say(
            tn(
              w.need,
              'Almost there, {have} of {n} pieces',
              'Almost there, {have} of {n} pieces',
              { have: num(w.have) }
            ),
            getting
          );
        if (w.last)
          return say(
            isLastOne(w)
              ? tc('of a file', 'Waiting for the last piece…')
              : tc('of a file', 'Waiting for the last pieces…'),
            getting
          );
      }
      if (w.seconds == null) return say(getting);
      if (!w.seconds)
        return say(tc('a video or song starts', 'Any moment now…'), getting);
      const time = timeText(w.seconds);
      return say(
        heard
          ? tc('the song; time: 12 s', 'Goes on in about {time}', { time })
          : tc('a video or song; time: 12 s', 'Starts in about {time}', {
              time,
            }),
        getting
      );
    }
  }
}
