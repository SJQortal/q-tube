// Shapes shared by the data layer and the screens.
import type { WatchNextRef } from './metaDoc';
import type { MusicFile } from './music/types.ts';
import type { ListedSong } from './playlistSongs.ts';

export type { QComment } from './commentTree.ts';
export type { CommentThread } from './threads';
export type { WatchNextRef } from './metaDoc';

export interface VideoCard {
  name: string;
  identifier: string;
  metadataId: string;
  title: string;
  created: number;
  updated?: number;
  category: number | null;
  subcategory?: number | null;
  /** The exact categories, when the publisher picked them (genres.ts). */
  genres?: readonly number[] | null;
  size: number;
  /** An episode of SubWire (lib/sources/subwire.ts), and its id there: known only in Podcasts. */
  source?: 'subwire';
  sourceId?: string;
  /** Its title there, where the video has another one, and the line under it. */
  sourceTitle?: string;
  sourceAbout?: string;
}

export interface FeedQuery {
  query?: string;
  names?: string[];
  /** Only videos that are all of these (genres.ts); none: every video. */
  categories?: readonly number[];
  /** One video per channel (the newest of each): a varied mix instead of one busy channel. */
  mix?: boolean;
  before?: number;
  limit?: number;
}

export interface FeedPage {
  items: VideoCard[];
  nextBefore: number | null;
}

export interface CardMeta {
  title: string;
  duration: number | null;
  /** The release year the publisher set (movies and series). */
  year: number | null;
  category: number | null;
  subcategory?: number | null;
  genres?: readonly number[] | null;
  extracts: number;
  /** It has a hover clip (queries.ts useHoverClip). */
  clip: boolean;
}

export interface VideoDetail {
  name: string;
  identifier: string;
  metadataId: string;
  title: string;
  description: string;
  htmlDescription?: string;
  category: number | null;
  subcategory: number | null;
  /** The exact genres or categories, when the publisher picked them (genres.ts). */
  genres?: readonly number[] | null;
  duration: number | null;
  fileSize: number | null;
  created: number | null;
  updated: number | null;
  commentsId?: string;
  videoType?: string;
  extracts: number;
  /** It has a hover clip (queries.ts useHoverClip). */
  clip: boolean;
  sourceUrl: string | null;
  /** The whole metadata document (the editor needs it). */
  raw: Record<string, unknown>;
  videoRef: { name: string; identifier: string; service: string };
  /** The release year the publisher set (movies and series). */
  year?: number | null;
  /** Vertical lines of the video (360, 720, 1080…), when the publisher set it. */
  quality?: number | null;
  /** The publisher's picks that play after this video (at most two; never the video itself). */
  watchNext?: WatchNextRef[];
  /** The name exactly as the node returns it (the route may differ in case): every TitleRef uses this. */
  rowName: string;
}

export interface ResourceStatus {
  status: string;
  localChunkCount?: number;
  totalChunkCount?: number;
  percentLoaded?: number;
  /** Only while the node streams the file: whether it has enough of it to start (lib/streaming.ts). */
  streamable?: boolean;
  /** While `streamable` is false and it is known: how many of the pieces that it needs to start are there, of about how many. */
  localStartChunkCount?: number;
  totalStartChunkCount?: number;
  /** Together with `streamable`: where the video plays without waiting for the download, in percent of the file. */
  loadedParts?: { from: number; to: number }[];
}

export interface ChannelInfo {
  name: string;
  owner: string | null;
  registered: number | null;
  isMine: boolean;
  description: string | null;
  followed: boolean;
  subscribed: boolean;
}

export type LikeType = 'LIKE' | 'DISLIKE' | 'NEUTRAL';

/** Someone who likes a video, and since when. */
export interface Liker {
  name: string;
  at: number;
}

export interface LikeSummary {
  likes: number;
  /** Who they are, the newest like first (as many as `likes` says). */
  likers: Liker[];
  dislikes: number;
  /** Who they are, for the labels beside comments (as many as `dislikes` says). */
  dislikers: string[];
  mine: LikeType;
}

export interface SuperLike {
  name: string;
  identifier: string;
  amount: number;
  comment: string;
  created: number;
  signature: string;
  /** The video it was sent for (recent Super Likes across Q-Tube). */
  video?: { name: string; metadataId: string };
}

export interface VideoRefInput {
  name: string;
  metadataId: string;
  created: number | null;
}

export interface LibraryVideo {
  name: string;
  identifier: string;
  metadataId: string;
  title: string;
  addedAt?: number;
  /** When the video was published, if this device knows. */
  published?: number | null;
}

export interface HistoryEntry extends LibraryVideo {
  position: number;
  duration: number | null;
  watchedAt: number;
  category?: number | null;
  subcategory?: number | null;
  genres?: readonly number[] | null;
  /** It was opened in Podcasts. */
  podcast?: boolean;
}

export interface Session {
  address: string;
  publicKey?: string;
  names: string[];
  primaryName: string | null;
  /** The name new comments, likes, Revs and publishes use (one of `names`); null without names. */
  activeName: string | null;
  /** The node has not listed the names yet: `names` is empty because of that, not for want of a name. */
  namesUnread?: boolean;
}

export interface PlaylistItem {
  name: string;
  metadataId: string;
  identifier: string;
  title: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  episodeKind?: 'episode' | 'chapter' | 'part';
  label?: string;
  order?: number;
  code?: string;
  duration?: number;
  /** The title the playlist itself gives this entry (`playlistTitle`), if any. */
  playlistTitle?: string;
}

export interface Playlist {
  name: string;
  identifier: string;
  title: string;
  description: string;
  image: string | null;
  videos: PlaylistItem[];
  /** Its songs, each with its place among `videos` (lib/playlistSongs.ts). */
  songs?: readonly ListedSong[];
  created: number | null;
  raw: Record<string, unknown>;
  /** The body is a deleted placeholder (`D`): "This playlist was removed". */
  removed?: boolean;
  category?: number | null;
  subcategory?: number | null;
  genres?: readonly number[] | null;
  year?: number | null;
  commentsId?: string;
}

export interface PlaylistCard {
  name: string;
  identifier: string;
  title: string;
  created: number;
  updated?: number;
  /** Its videos, from the QDN header; null when the header cannot tell (no codes, cut, or damaged by the classic editor). */
  count: number | null;
  /** Its songs, from the header too. */
  songs?: number;
  /** The QDN title is missing or cut: use the summary's title once it is loaded (playlistCardTitle). */
  titleGuessed?: boolean;
  category?: number | null;
  subcategory?: number | null;
  genres?: readonly number[] | null;
}

/** What a playlist card shows, from one read of the playlist (kept on this device until it changes). */
export interface PlaylistSummary {
  title: string;
  /** Its videos. */
  count: number;
  songs?: number;
  /** Sum of the entries' durations (seconds); 0 when no entry has one. */
  totalSec: number;
  /** Object URL of the cover (the playlist's picture, else the first video's poster); null when there is none. */
  image: string | null;
  /** Without a picture of its own, and with a song first: the cover of that song. */
  songCover?: MusicFile | null;
  description: string;
  first: { name: string; metadataId: string } | null;
  kind: 'series' | 'collection' | 'playlist';
  /** How many seasons the entries name (0 when none). */
  seasons: number;
  year: number | null;
  /** The body is a deleted placeholder. */
  removed?: boolean;
}

/** A playlist saved on this device: an entry of a saved list (the original app's bookmarks) with `type: 'playlist'`. */
export interface SavedPlaylist {
  /** The saved list it is in. */
  listId: string;
  name: string;
  identifier: string;
  title: string;
  addedAt: number;
  created: number | null;
}

/** A playlist as published now (never from a cache), to edit it or add a video to it. */
export interface PlaylistSource {
  name: string;
  identifier: string;
  /** The body; null when it is a deleted placeholder (`removed`). */
  doc: Record<string, unknown> | null;
  removed: boolean;
  /** The node has no copy of it: `doc` is what this session published last. */
  remembered?: boolean;
  /** Its search row: the QDN title and description (`**category:…**` header) and the times. */
  row: { name: string; title: string | null; description: string | null; created: number; updated: number | null } | null;
}
