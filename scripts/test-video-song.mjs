// A music video as a song of the music player (src/qt/lib/music/videoSong.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-video-song.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isVideoSong, songOfVideo, videoOfSong } from '../src/qt/lib/music/videoSong.ts';
import { keptSongs } from '../src/qt/lib/music/keys.ts';

const video = { name: 'Some Channel', metadataId: 'qtube_vid_a-song_AbC123_metadata', title: 'The Lanterns - Night Train (Official Video)', created: 5 };

test('its title and artist come from the title of the video', () => {
  const s = songOfVideo(video);
  assert.equal(s.artist, 'The Lanterns');
  assert.equal(s.title, 'Night Train');
});

test('it goes by its listing, and leads back to the video', () => {
  const s = songOfVideo(video);
  assert.equal(s.key, 'DOCUMENT/Some Channel/qtube_vid_a-song_AbC123_metadata');
  assert.ok(isVideoSong(s));
  assert.deepEqual(videoOfSong(s), { name: video.name, metadataId: video.metadataId });
});

test('it can be kept on the device like any song', () => assert.equal(keptSongs([structuredClone(songOfVideo(video))]).length, 1));
