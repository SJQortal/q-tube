// What the player needs of a song. Small: it is there from the start of the app.
import { resourceUrl } from '../core';
import type { Song } from './types.ts';

/**
 * The address the song plays from. The type the node gives it says nothing (many songs are sent as
 * image/jpeg): it is for an <audio> element to find out.
 */
export const songSrc = (
  s: Pick<Song, 'service' | 'name' | 'identifier'>
): string => resourceUrl(s.service, s.name, s.identifier);

export { artistLabel, fileKey } from './keys.ts';
