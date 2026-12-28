// Reads a song's file, whatever it is: by its first bytes, not by its name.
import { phrase } from '../i18n.ts';
import { isAac, readAac } from './aac.ts';
import {
  be,
  damaged,
  letters,
  SongError,
  Source,
  unknownFormat,
} from './bytes.ts';
import { isFlac, readFlac } from './flac.ts';
import { readM4a } from './m4a.ts';
import { isMp3, readMp3 } from './mp3.ts';
import { readOgg } from './ogg.ts';
import { isPacked, type Song } from './sound.ts';
import { eitherTags, id3AtStart, tagsAtEnd } from './tags.ts';
import { isWav, readWav } from './wav.ts';
import { isWebm, readWebm } from './webm.ts';

const ENDINGS = [
  'mp3',
  'm4a',
  'm4b',
  'aac',
  'flac',
  'ogg',
  'oga',
  'opus',
  'wav',
  'weba',
  'mka',
];

/** What a file window offers. */
export const SONG_ACCEPT = ['audio/*', ...ENDINGS.map((x) => `.${x}`)].join(
  ','
);

/** Whether a picked file is a song: by its type, else by its ending. */
export function isSongFile(f: { name: string; type: string }): boolean {
  if (f.type.startsWith('audio/')) return true;
  // Systems that do not know the type say nothing, or "some bytes"; Ogg is often no more than that.
  if (f.type && !/^application\/(octet-stream|ogg|x-flac)$/.test(f.type))
    return false;
  return ENDINGS.includes(f.name.toLowerCase().split('.').pop() ?? '');
}

/** Formats that people have songs in and that are known here only by name. */
function nameOf(b: Uint8Array): string | null {
  const word = letters(b, 0, 4);
  if (word === 'FORM') return 'AIFF';
  if (word === 'caff') return 'CAF';
  if (word === 'MAC ') return 'Monkey’s Audio (APE)';
  if (word === 'wvpk') return 'WavPack';
  if (word === 'MThd') return 'MIDI';
  if (word === '#!AM') return 'AMR';
  if (word === 'DSD ' || word === 'FRM8') return 'DSD';
  if (be(b, 0, 4) === 0x3026b275) return 'WMA';
  if (b[0] === 0xff && (b[1] & 0xe6) === 0xe4) return 'MP2';
  return null;
}

/** Seconds: 2 GB of the poorest sound are less than a month. */
const LONGEST = 31 * 24 * 3600;

/** Its tags, its length and where its sound is. Throws a SongError when it cannot be used. */
export async function readSongFile(
  file: Blob,
  o: { signal?: AbortSignal; onProgress?: (done: number) => void } = {}
): Promise<Song> {
  const src = new Source(file, { signal: o.signal, onRead: o.onProgress });
  if (!src.size) throw new SongError(phrase('This file is empty.'));
  const { sound, tags } = await read(src);
  const duration =
    sound.length / (isPacked(sound) ? sound.timescale : sound.rate);
  // One damaged number can make it years: its video would fill the memory.
  if (duration > LONGEST) throw damaged();
  return { sound, tags, duration };
}

async function read(src: Source): Promise<Pick<Song, 'sound' | 'tags'>> {
  const b = await src.at(0, 16);
  if (isWav(b)) return readWav(src);
  if (isWebm(b)) return readWebm(src);
  if (/^(ftyp|moov|mdat|wide|free|skip)$/.test(letters(b, 4, 4)))
    return readM4a(src);
  if (letters(b, 0, 4) === 'OggS') {
    const ogg = await readOgg(src);
    if (ogg) return ogg;
    throw new SongError(phrase('There is no sound in this file.'));
  }
  // The other ones can have ID3 tags before their sound, and older tags behind it.
  const { tags, end: from } = await id3AtStart(src);
  const head = await src.at(from, 16);
  const after = await tagsAtEnd(src);
  const end = Math.max(from, after.start);
  if (isFlac(head)) {
    const flac = await readFlac(src, from, end);
    return { sound: flac.sound, tags: eitherTags(flac.tags, tags) };
  }
  const own = eitherTags(tags, after.tags);
  if (await isMp3(src, from, end))
    return { sound: await readMp3(src, from, end), tags: own };
  if (await isAac(src, from, end))
    return { sound: await readAac(src, from, end), tags: own };
  const known = nameOf(head);
  if (known) throw unknownFormat(known);
  throw new SongError(
    phrase(
      'This is not a song that Q-Tube can read. MP3, M4A, FLAC, Opus, OGG and WAV work.'
    )
  );
}
