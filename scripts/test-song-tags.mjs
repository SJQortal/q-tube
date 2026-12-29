// The title, artist, album and cover in a song's file (src/qt/lib/song/tags.ts): ID3 in all its
// versions and scripts, Vorbis comments and iTunes' tags; and what is left out: pictures that are
// none, too big ones, and tags that make no sense.
// Run: node --experimental-strip-types --no-warnings --test scripts/test-song-tags.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tagBox } from '../src/qt/lib/mp4Boxes.ts';
import { coverOf, COVER_MAX, id3Size, id3Tag, itunesTags, readId3, tidy, vorbisComments, vorbisTags } from '../src/qt/lib/song/tags.ts';
import { be, box, bytes, comments, flacPicture, id3, id3Frame, png } from './made-songs.mjs';

const utf16 = (s, big = false) => [...s].flatMap((c) => (big ? [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255] : [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]));
const words = (t) => [t.title, t.artist, t.album];
/** The last byte of the picture: which of the made-up ones it is. */
const which = async (cover) => cover && new Uint8Array(await cover.arrayBuffer()).at(-1);

test('texts in every script that ID3 knows', () => {
  const t = readId3(id3(3, [id3Frame('TIT2', [1, 0xff, 0xfe, ...utf16('Море'), 0, 0]), id3Frame('TPE1', [1, 0xfe, 0xff, ...utf16('海辺', true)]), id3Frame('TALB', [0, 0x43, 0x61, 0x66, 0xe9])]));
  assert.deepEqual(words(t), ['Море', '海辺', 'Café']);
  const u = readId3(id3(4, [id3Frame('TIT2', [3, ...Buffer.from('Lågt vatten\0')]), id3Frame('TPE1', [3, ...Buffer.from('Ada\0Bo')]), id3Frame('TALB', [2, ...utf16('Ὠδή', true)])]));
  assert.deepEqual(words(u), ['Lågt vatten', 'Ada, Bo', 'Ὠδή']);
});

test('the number on the album, behind that of the disc', () => {
  const id = (...list) => readId3(id3(3, list.map(([name, text]) => id3Frame(name, bytes(0, text))))).track;
  assert.deepEqual([id(['TRCK', '3/12']), id(['TRCK', '03'], ['TPOS', '2/2']), id(['TPOS', '2']), id(['TRCK', 'A1']), id(['TRCK', '0'])], [1003, 2003, null, null, null]);
  assert.equal(readId3(id3(2, [bytes('TRK', be(3, 3), bytes(0, '11'))])).track, 1011);
  assert.equal(vorbisTags(comments('TRACKNUMBER=7', 'DISCNUMBER=3')).track, 3007);
  assert.equal(vorbisTags(comments('TITLE=Tide')).track, null);
  const data = (n) => box('data', be(0, 8), be(0, 2), be(n, 2), be(12, 2), be(0, 2));
  assert.equal(itunesTags(bytes(new Uint8Array(0), box('udta', box('meta', be(0, 4), box('ilst', box('trkn', data(5)), box('disk', data(2))))))).track, 2005);
});

test('the year of an album, as each kind of file says it', () => {
  const id = (version, name, text) => readId3(id3(version, [id3Frame(name, bytes(0, text))])).year;
  assert.equal(id(3, 'TYER', '1998'), 1998);
  assert.equal(id(3, 'TDRC', '2003-05-01'), 2003);
  assert.equal(id(3, 'TYER', '98'), null);
  assert.equal(id(3, 'TYER', '19980501'), null);
  assert.equal(readId3(id3(2, [bytes('TYE', be(5, 3), bytes(0, '1971'))])).year, 1971);
  assert.equal(vorbisTags(comments('DATE=2011-01-02')).year, 2011);
  assert.equal(vorbisTags(comments('YEAR=1985')).year, 1985);
  assert.equal(vorbisTags(comments('TITLE=Tide')).year, null);
});

test('ID3 version 2, with its short names and its own kind of picture', async () => {
  const f = (name, body) => bytes(name, be(body.length, 3), body);
  const t = readId3(id3(2, [f('TT2', bytes(0, 'Tide\0')), f('TP2', bytes(0, 'Band')), f('TAL', bytes(0, 'Shore')), f('PIC', bytes(0, 'PNG', 3, 'front\0', png(7)))]));
  assert.deepEqual(words(t), ['Tide', 'Band', 'Shore']);
  assert.equal(t.cover.type, 'image/png');
  assert.equal(await which(t.cover), 7);
});

const apic = (use, data, about = 'x') => id3Frame('APIC', bytes(0, 'image/png\0', use, about, 0, data));

test('of several pictures the front cover, and an icon only when there is nothing else', async () => {
  assert.equal(await which(readId3(id3(3, [apic(4, png(1)), apic(3, png(2)), apic(3, png(3))])).cover), 2);
  assert.equal(await which(readId3(id3(3, [apic(1, png(1)), apic(0, png(2))])).cover), 2);
  assert.equal(await which(readId3(id3(3, [apic(1, png(1))])).cover), 1);
  // Its words in two bytes a letter, with a zero in the first half of one.
  const wide = id3Frame('APIC', bytes(1, 'image/png\0', 3, [0xff, 0xfe, 0x00, 0x01, 0x41, 0x00, 0, 0], png(9)));
  assert.equal(await which(readId3(id3(3, [wide])).cover), 9);
});

test('what is no picture is no cover', () => {
  assert.equal(readId3(id3(3, [apic(3, bytes('<html>not a picture</html>'))])).cover, null);
  assert.equal(readId3(id3(3, [id3Frame('APIC', bytes(0, '-->\0', 3, 0, 'http://example.org/a.png'))])).cover, null);
  assert.equal(coverOf(bytes(0xff, 0xd8)), null);
  const big = new Uint8Array(COVER_MAX + 1);
  big.set([0xff, 0xd8]);
  assert.equal(coverOf(big), null);
  assert.equal(coverOf(big.subarray(0, COVER_MAX)).type, 'image/jpeg');
  for (const [b, type] of [[bytes('RIFF', be(0, 4), 'WEBP', new Uint8Array(9)), 'image/webp'], [bytes('GIF89a', new Uint8Array(20)), 'image/gif'], [bytes(be(28, 4), 'ftypavif', new Uint8Array(20)), 'image/avif']]) assert.equal(coverOf(b).type, type);
});

test('tags with zeros put in, a second header, and frames that are packed', async () => {
  // 0xFF 0x00 stands for 0xFF.
  const picture = bytes(png(0xff));
  const apart = (b) => b.flatMap((x) => (x === 0xff ? [0xff, 0] : [x]));
  const all = apart([...apic(3, picture), ...id3Frame('TIT2', bytes(0, 'Gulls'))]);
  const t = readId3(id3(3, [all], 0x80));
  assert.equal(await which(t.cover), 0xff);
  assert.equal(t.title, 'Gulls');
  // Version 4 does that in each frame, and says how long it was before.
  const body = bytes(0, 'image/png\0', 3, 0, picture);
  const u = readId3(id3(4, [id3Frame('APIC', [0, 0, 0, body.length, ...apart([...body])], 0x03)]));
  assert.equal(await which(u.cover), 0xff);
  const second = readId3(id3(3, [be(6, 4), new Uint8Array(6), id3Frame('TIT2', bytes(0, 'Oar'))], 0x40));
  assert.equal(second.title, 'Oar');
  assert.equal(readId3(id3(3, [id3Frame('TIT2', bytes(0, 'packed'), 0x80), id3Frame('TPE1', bytes(0, 'plain'))])).artist, 'plain');
});

test('version 4 with sizes as version 3 writes them', () => {
  const long = 'x'.repeat(300);
  const t = readId3(id3(4, [id3Frame('TALB', bytes(0, long)), id3Frame('TIT2', bytes(0, 'Next'))]));
  assert.deepEqual([t.album, t.title], [long, 'Next']);
});

test('a tag that breaks off gives what came before', () => {
  const t = readId3(id3(3, [id3Frame('TIT2', bytes(0, 'Here')), bytes('TPE1', be(5000, 4), 0, 0, 0, 'cut')]));
  assert.deepEqual(words(t), ['Here', null, null]);
  assert.equal(id3Size(bytes('ID3', 9, 0, 0, 0, 0, 0, 10)), 0);
  assert.equal(id3Size(bytes('ID3', 3, 0, 0, 0x80, 0, 0, 10)), 0);
  assert.equal(id3Size(bytes('ID3', 4, 0, 0x10, 0, 0, 1, 0)), 148);
});

test('Vorbis comments, with a picture as text or beside them', async () => {
  const picture = Buffer.from(flacPicture(3, png(4))).toString('base64');
  const t = vorbisTags(comments('Title=Low tide', 'ARTIST=A', 'ARTIST=B', 'ARTIST=A', 'ALBUM=', 'nothing', `metadata_block_picture=${picture}`));
  assert.deepEqual(words(t), ['Low tide', 'A, B', null]);
  assert.equal(await which(t.cover), 4);
  const u = vorbisTags(comments('ALBUMARTIST=Many', 'METADATA_BLOCK_PICTURE=%%%'), [flacPicture(4, png(1)), flacPicture(3, png(2)), bytes(be(3, 4), be(2 ** 31, 4))]);
  assert.equal(u.artist, 'Many');
  assert.equal(await which(u.cover), 2);
  assert.deepEqual(words(vorbisTags(new Uint8Array())), [null, null, null]);
});

test('what is written is read again', () => {
  const both = ['Низкая вода 🌊', 'Ada & Bo'];
  assert.deepEqual(words(readId3(id3Tag(...both))), [...both, null]);
  assert.equal(id3Tag('', '').length, 0);
  assert.deepEqual(words(vorbisTags(vorbisComments([`TITLE=${both[0]}`, `ARTIST=${both[1]}`]))), [...both, null]);
  assert.deepEqual(words(itunesTags(tagBox({ title: both[0], artist: both[1], album: 'Third' }))), [...both, 'Third']);
});

test("iTunes' tags: a cover, another script, and a list that lies about its size", async () => {
  const data = (kind, b) => box('data', be(kind, 4), be(0, 4), b);
  const ilst = box('ilst', box('\u00a9nam', data(2, utf16('Ночь', true))), box('aART', data(1, bytes('Many'))), box('covr', data(13, png(1)), data(14, png(2))), bytes(be(5000, 4), '\u00a9alb'));
  const t = itunesTags(box('udta', box('meta', be(0, 4), box('hdlr', new Uint8Array(25)), ilst)));
  assert.deepEqual(words(t), ['Ночь', 'Many', null]);
  assert.equal(await which(t.cover), 1);
  // As QuickTime writes it, without a version.
  assert.equal(itunesTags(box('meta', box('ilst', box('\u00a9nam', data(1, bytes('Plain')))))).title, 'Plain');
});

test('a text is one line, and not endless', () => {
  assert.equal(tidy('  a\n\tb\u0000 \u2028c '), 'a b c');
  assert.equal(tidy(' \u0000 '), null);
  assert.equal(tidy(null), null);
  assert.equal(tidy('🌊'.repeat(900)), '🌊'.repeat(500));
});
