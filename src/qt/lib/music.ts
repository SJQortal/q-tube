// Music (Ear-Bump, Q-Music and Q-Share songs), as its pages use it. What runs from the start of the
// app (the player's bar) imports the small parts it needs instead: music/types, kept, paths, covers
// and song.
export * from './music/covers';
export * from './music/genres';
export * from './music/kept';
export * from './music/library';
export * from './music/paths';
export * from './music/queries';
export { SOURCE_NAMES } from './music/parse';
export { albumKey, artistLabel, fileKey } from './music/keys';
export { songSrc } from './music/song';
export { artistKey } from './music/text';
export type * from './music/types';
export * from './music/videoKinds';
export * from './music/videoList';
export * from './music/videoQueue';
export * from './music/videoTitle';
