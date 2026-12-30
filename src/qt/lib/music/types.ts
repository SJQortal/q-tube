// Shapes of Music: songs, albums and artists as its pages and its player use them.
import type { VideoCard } from '../types';
import type { MusicGenre } from './genres.ts';

/** Where a song was published: Ear-Bump, Q-Music, a file of a share in Q-Share, or a video of Q-Tube (videoSong.ts). */
export type SongSource = 'earbump' | 'qmusic' | 'qshare' | 'qtube';

/** A file on QDN. */
export interface MusicFile {
  service: string;
  name: string;
  identifier: string;
}

/** A video in Q-Tube's category Music, with the beginning of its description. */
export interface MusicVideo {
  v: VideoCard;
  about: string;
}

export interface Song extends MusicFile {
  /** `<service>/<publisher>/<identifier>`: the same song has the same key everywhere, and at the next visit. */
  key: string;
  source: SongSource;
  title: string;
  /** Null when its publisher did not say (artistLabel gives the text to show). The publisher is `name`. */
  artist: string | null;
  /** The artist as Ear-Bump itself lists it, letter for letter: its page there goes by it. */
  listedAs?: string;
  /** The album its publisher named; for a Q-Share track the share it is in. */
  album: string | null;
  /** The share it is a track of (albumKey), Q-Share only. */
  albumKey?: string;
  /** Its number on the album. */
  track?: number;
  /** At most three; none when it is not known. */
  genres: readonly MusicGenre[];
  /** Its picture, which may not exist (covers.ts); null when there is none for sure. */
  cover: MusicFile | null;
  /** Of the file, in bytes; 0 when not known. */
  size: number;
  created: number;
  updated?: number;
  /** The node had the whole file when the list was read: it starts at once. */
  onNode?: boolean;
  /** Speech (a podcast, an audiobook): kept with the list, shown nowhere. */
  talk?: boolean;
  /** Named after its identifier: the node's list came without its title. */
  bare?: boolean;
}

/** A share of Q-Share filed under Music. Its tracks are in a document that is read when it is opened. */
export interface Album {
  /** `<publisher>/<identifier>`. */
  key: string;
  /** Its publisher. */
  name: string;
  identifier: string;
  title: string;
  /** Null when its title does not say. */
  artist: string | null;
  year: number | null;
  /** As its publisher wrote it; null when not said (the tracks tell, once read). */
  trackCount: number | null;
  /** How long it is, as its publisher wrote it ("1h 46m", "49:36"). */
  length: string | null;
  genres: readonly MusicGenre[];
  created: number;
  updated?: number;
}

/** What an album's document says. */
export interface AlbumTracks {
  /** The version of the album it is of (its row's time). */
  stamp: number;
  /** Its whole title: the list has it cut after 50 letters. */
  title: string;
  tracks: Song[];
  cover: MusicFile | null;
  description: string;
  /** Files that cannot be played here (an archive, a text). */
  others: number;
}

export interface Artist {
  /** artistKey of its name: one artist, however it is written. */
  key: string;
  /** The way it is written most. */
  name: string;
  songs: number;
  albums: number;
  /** The picture of the newest song that has one. */
  cover: MusicFile | null;
}
