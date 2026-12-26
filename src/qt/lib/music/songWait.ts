// The wait for a song in the words of the music player. Pure, so it can be tested on its own.
import { inTime, type StartWait } from '../startWait.ts';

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
      if (w.seconds == null) return say(getting);
      if (!w.seconds) return say('Any moment now…', getting);
      return say(
        `${heard ? 'Goes on' : 'Starts'} in about ${inTime(w.seconds).join(' ')}`,
        getting
      );
    }
  }
}
