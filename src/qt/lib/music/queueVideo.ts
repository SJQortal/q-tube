// A music video put in the music player's queue, from a video's own menus: its sound plays there.
import { addToQueue, playNext } from './player';
import { knowsArtistNow } from './queries';
import { songOfVideo, type VideoRef } from './videoSong.ts';

export const playVideoNext = (v: VideoRef): void =>
  playNext(songOfVideo(v, knowsArtistNow()));
export const addVideoToQueue = (v: VideoRef): void =>
  addToQueue(songOfVideo(v, knowsArtistNow()));
