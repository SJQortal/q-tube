// The wait for a song in the words of the music player. Pure, so it can be tested on its own.
import {
  inTime,
  isLastOne,
  startsFrom,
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
  const getting = heard ? 'Getting more of this song…' : 'Getting this song…';
  switch (w.phase) {
    case 'connect':
      return say(getting);
    case 'search':
      return say(
        w.unusual ? 'Still looking for this song…' : 'Looking for this song…'
      );
    case 'stuck':
      return say(
        w.unusual
          ? 'Some pieces are missing on the network…'
          : 'Waiting for more pieces…'
      );
    case 'build':
      return say('Preparing this song…');
    case 'fetch':
      return say(`${getting}${w.percent ? ` ${w.percent}%` : ''}`, getting);
    case 'ready':
      return say(heard ? getting : 'Starting…');
    default: {
      if (w.seconds == null && w.have != null && w.need != null) {
        if (w.almost)
          return say(`Almost there, ${w.have} of ${w.need} pieces`, getting);
        if (w.last)
          return say(
            isLastOne(w)
              ? 'Waiting for the last piece…'
              : 'Waiting for the last pieces…',
            getting
          );
      }
      if (w.seconds == null) return say(getting);
      if (!w.seconds) return say('Any moment now…', getting);
      const time = inTime(w.seconds).join(' ');
      return say(
        heard ? `Goes on in about ${time}` : `Starts in about ${time}`,
        getting
      );
    }
  }
}
