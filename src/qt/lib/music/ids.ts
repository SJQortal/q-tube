// What a song's names may look like, small enough for what runs from the start of the app. All of
// it comes from strangers.

export const EARBUMP_PREFIX = 'earbump_song_';
export const QMUSIC_PREFIX = 'enjoymusic_song_';
export const QSHARE_PREFIX = 'qshare_file_';

// (Not "." or "..": in an address they lead to another one.)
const ID = /^(?!\.\.?$)[^/\\?#%\p{Cc}]{1,64}$/u;
export const isId = (x: unknown): x is string =>
  typeof x === 'string' && ID.test(x);
/** A registered name can hold nearly anything, but is at most 40 bytes long. */
export const isName = (x: unknown): x is string =>
  typeof x === 'string' &&
  x.trim() !== '' &&
  x.length <= 40 &&
  x !== '.' &&
  x !== '..';
