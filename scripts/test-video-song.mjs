// A music video as a song of the music player (src/qt/lib/music/videoSong.ts).
// Run: node --experimental-strip-types --no-warnings --test scripts/test-video-song.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isVideoSong, namedFile, songOfVideo, usualFile, videoOfSong } from '../src/qt/lib/music/videoSong.ts';
import { keptSongs } from '../src/qt/lib/music/keys.ts';
import { fromKept, queueOf, songNow, stepOn, toKeep, withLast } from '../src/qt/lib/music/queue.ts';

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

test('the file it plays from is the one its listing names', () => {
  const s = songOfVideo(video);
  const usual = { service: 'VIDEO', name: 'Some Channel', identifier: 'qtube_vid_a-song_AbC123' };
  assert.deepEqual(usualFile(s), usual);
  const named = { service: 'VIDEO', name: 'Other Channel', identifier: 'qtube_vid_new-upload_ZyX987' };
  assert.deepEqual(namedFile({ ...named, more: 1 }, s), named);
  assert.deepEqual(namedFile({ name: named.name, identifier: named.identifier }, s), named);
  for (const bad of [undefined, null, 'text', [], {}, { name: 'A' }, { name: 'A', identifier: '' }, { name: {}, identifier: 5 }]) assert.deepEqual(namedFile(bad, s), usual);
});

test('a listing that names no file leads nowhere else on the node', () => {
  const song = songOfVideo(video);
  const file = { service: 'VIDEO', name: 'Night Boats', identifier: 'qtube_vid_x_Ab12Cd' };
  for (const bad of [{ service: '..' }, { service: '../admin/restart?' }, { service: 'VIDEO/a' }, { name: '..' }, { identifier: '..' }, { identifier: '../../x' }, { name: 'x'.repeat(5000) }])
    assert.deepEqual(namedFile({ ...file, ...bad }, song), usualFile(song), JSON.stringify(bad).slice(0, 60));
  for (const service of ['VIDEO', 'AUDIO', 'GIF_REPOSITORY']) assert.deepEqual(namedFile({ ...file, service }, song), { ...file, service });
  for (const service of ['', null]) assert.deepEqual(namedFile({ ...file, service }, song), file);
});

test('a queue of songs and videos is the same after it was kept', () => {
  const song = { ...songOfVideo(video), service: 'AUDIO', identifier: 'earbump_song_x', key: 'AUDIO/Some Channel/earbump_song_x', source: 'earbump', size: 9 };
  const q = stepOn(withLast(queueOf([song, songOfVideo(video)], 0, { shuffle: false, repeat: 'no' }), [{ ...song, key: 'AUDIO/Some Channel/y', identifier: 'y' }]), true);
  assert.ok(isVideoSong(songNow(q)));
  const back = fromKept(structuredClone(toKeep(q)));
  assert.deepEqual(back.items.map((x) => x.song.key), q.items.map((x) => x.song.key));
  assert.deepEqual(songNow(back), songNow(q));
});
