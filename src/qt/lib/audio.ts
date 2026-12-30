// Audio only: copy the sound of an MP4 video into a file of its own, without re-encoding: AAC into a
// plain .m4a, and MP3, FLAC and Opus (a song that was published as a video, components/publish/
// songVideo.ts) back into the kind of file they came from.
// mp4box reads the video as it streams in; the file is written here (an .m4a with one track, one
// chunk, "moov" first so players can start it at once), with the video's title and channel as the
// sound's title and artist (tags that music players read).

import { createFile, DataStream, Endianness, MP4BoxBuffer, type ISOFile, type Sample } from 'mp4box';
import { phrase, PhraseError } from './i18n.ts';
import { box, boxAt, full, tagBox, tagText, UNITY, W, type SoundTags } from './mp4Boxes.ts';
import { joined, le } from './song/bytes.ts';
import { flacStart } from './song/flac.ts';
import { newLengthFrame } from './song/mp3.ts';
import { opusHead, writeOgg } from './song/ogg.ts';
import { sum } from './song/sound.ts';
import { id3Tag } from './song/tags.ts';

export class AudioError extends PhraseError {}

interface AudioSample {
  data: Uint8Array;
  duration: number;
}

export interface SavedSound {
  bytes: Uint8Array;
  /** The ending of its file, and the type that goes with it. */
  ext: 'm4a' | 'mp3' | 'flac' | 'opus';
  type: string;
}

const KINDS: { is: RegExp; ext: SavedSound['ext']; type: string }[] = [
  { is: /^mp4a\.(6b|69)\b/i, ext: 'mp3', type: 'audio/mpeg' },
  { is: /^mp4a/, ext: 'm4a', type: 'audio/mp4' },
  { is: /^flac$/i, ext: 'flac', type: 'audio/flac' },
  { is: /^opus$/i, ext: 'opus', type: 'audio/ogg' },
];

/** Where the index ("moov") is, from the first bytes: at the start, after the media data, or not known yet. */
function moovPlace(head: Uint8Array): { at: 'start' } | { at: 'end'; offset: number } | null {
  const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  let pos = 0;
  while (pos + 16 <= head.length) {
    let size = dv.getUint32(pos);
    const type = String.fromCharCode(head[pos + 4], head[pos + 5], head[pos + 6], head[pos + 7]);
    if (size === 1) size = Number(dv.getBigUint64(pos + 8));
    if (type === 'moov') return { at: 'start' };
    if (type === 'mdat') return size > 8 ? { at: 'end', offset: pos + size } : null;
    if (size < 8) return null;
    pos += size;
  }
  return null;
}

/**
 * An MP4 video's sound as a file of its own. `total` is the video size, for progress. `fetchFrom`
 * reads the file from an offset (an HTTP range): used when the index is at the end of the file,
 * so it is read first and the video still streams through without being held in memory.
 */
export async function soundOf(body: ReadableStream<Uint8Array>, total: number, onProgress?: (frac: number | null) => void, fetchFrom?: (offset: number) => Promise<ArrayBuffer>, tags?: SoundTags): Promise<SavedSound> {
  const src = createFile() as ISOFile;
  let failure: Error | null = null;
  let audioId = -1;
  let entryBytes: Uint8Array | null = null;
  let timescale = 0;
  let kind = KINDS[1];
  /** Which part of the sound is to be heard, in its own ticks: what comes before the song is not. */
  let heard: { skip: number; length: number } | null = null;
  const samples: AudioSample[] = [];
  /** What came up to the index: mp4box does not give everything back that it says about the sound. */
  let start: { at: number; bytes: Uint8Array }[] = [];

  src.onError = (_mod: string, msg: string) => {
    failure = new AudioError(phrase('This video file could not be read ({reason}).', { reason: msg }));
  };
  src.onReady = (info) => {
    const a = info.audioTracks[0];
    if (!a) {
      failure = new AudioError(phrase('This video has no sound.'));
      return;
    }
    const found = KINDS.find((k) => k.is.test(a.codec));
    if (!found) {
      failure = new AudioError(phrase('Its sound is {codec}, which cannot go in an .m4a file without converting.', { codec: a.codec }));
      return;
    }
    kind = found;
    const entry = src.getTrackById(a.id)?.mdia.minf.stbl.stsd.entries[0];
    if (!entry) {
      failure = new AudioError(phrase('This video file could not be read.'));
      return;
    }
    if (kind.ext === 'm4a') {
      const ds = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
      entry.write(ds as unknown as Parameters<typeof entry.write>[0]);
      entryBytes = new Uint8Array(ds.buffer, 0, ds.getPosition()).slice();
    } else {
      const from = entry.start ?? 0;
      entryBytes = new Uint8Array(entry.size);
      for (const { at, bytes } of start) {
        const part = bytes.subarray(Math.max(0, from - at), Math.max(0, from + entry.size - at));
        if (part.length) entryBytes.set(part, Math.max(0, at - from));
      }
      const edit = a.edits?.length === 1 ? a.edits[0] : null;
      if (edit && edit.media_time >= 0) heard = { skip: edit.media_time, length: Math.round((edit.segment_duration * a.timescale) / info.timescale) };
    }
    start = [];
    audioId = a.id;
    timescale = a.timescale;
    // Every track is "extracted", so the stream can drop what it has read (video samples are thrown away).
    for (const t of info.tracks) src.setExtractionOptions(t.id, undefined, { nbSamples: 400 });
    src.start();
  };
  src.onSamples = (id: number, _user: unknown, list: Sample[]) => {
    if (id === audioId) for (const s of list) if (s.data) samples.push({ data: s.data, duration: s.duration });
    src.releaseUsedSamples(id, list[list.length - 1].number + 1);
  };

  const reader = body.getReader();
  // Hold the first bytes until it is clear where the index is.
  const held: Uint8Array[] = [];
  let heldBytes = 0;
  let place: ReturnType<typeof moovPlace> = null;
  let ended = false;
  while (!place && heldBytes < 1 << 20) {
    const { done, value } = await reader.read();
    if (done) {
      ended = true;
      break;
    }
    held.push(value);
    heldBytes += value.length;
    const head = new Uint8Array(heldBytes);
    let at = 0;
    for (const h of held) {
      head.set(h, at);
      at += h.length;
    }
    place = moovPlace(head);
  }
  if (place?.at === 'end' && fetchFrom && (!total || place.offset < total)) {
    const tail = await fetchFrom(place.offset).catch((e: unknown) => {
      void reader.cancel().catch(() => undefined);
      throw e;
    });
    start.push({ at: place.offset, bytes: new Uint8Array(tail) });
    src.appendBuffer(MP4BoxBuffer.fromArrayBuffer(tail, place.offset));
    if (failure) {
      await reader.cancel().catch(() => undefined);
      throw failure;
    }
  }
  let offset = 0;
  const next = async (): Promise<Uint8Array | null> => {
    const h = held.shift();
    if (h) return h;
    if (ended) return null;
    const { done, value } = await reader.read();
    return done ? null : value;
  };
  for (;;) {
    const value = await next();
    if (!value) break;
    const buf = MP4BoxBuffer.fromArrayBuffer(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer, offset);
    if (audioId < 0) start.push({ at: offset, bytes: value });
    offset += value.byteLength;
    src.appendBuffer(buf);
    if (failure) {
      await reader.cancel().catch(() => undefined);
      throw failure;
    }
    onProgress?.(total ? Math.min(1, offset / total) : null);
  }
  src.flush();
  if (failure) throw failure;
  if (!entryBytes || !samples.length) throw new AudioError(phrase('No sound found in this video.'));
  if (kind.ext !== 'm4a') {
    const { skip, length } = heard ?? { skip: 0, length: 0 };
    // 0: to the end. A video made for streaming does not know how long it will be.
    const bytes = writeOwn(kind.ext, entryBytes, samples, { skip, length: length || sum(samples.map((x) => x.duration)) - skip }, tags);
    if (bytes) return { bytes, ext: kind.ext, type: kind.type };
    // The older kinds of MPEG sound are named as MP3 is: they go into an .m4a.
    if (kind.ext !== 'mp3') throw new AudioError(phrase('This video file could not be read.'));
  }
  return { bytes: writeM4a(entryBytes, timescale, samples, tags), ext: 'm4a', type: 'audio/mp4' };
}

/** A song's packets as the file they came from. Null when the video does not say what that needs. */
function writeOwn(ext: 'mp3' | 'flac' | 'opus', entry: Uint8Array, samples: AudioSample[], { skip, length }: { skip: number; length: number }, tags: SoundTags = {}): Uint8Array | null {
  const packets = samples.map((s) => s.data);
  const [title, artist] = [tagText(tags.title ?? ''), tagText(tags.artist ?? '')];
  if (ext === 'mp3') {
    const first = newLengthFrame(packets[0], packets.map((p) => p.length), skip, length);
    return first && joined([id3Tag(title, artist), first, ...packets]);
  }
  const comments = [...(title ? [`TITLE=${title}`] : []), ...(artist ? [`ARTIST=${artist}`] : [])];
  // What its decoder needs is in a box behind the entry's own 36 bytes.
  const about = boxAt(entry.subarray(36), ext === 'flac' ? 'dfLa' : 'dOps');
  if (!about) return null;
  if (ext === 'opus') {
    const head = opusHead(about);
    // An Ogg file always leaves out what its head says: the video may, or may not.
    return joined(writeOgg(head, packets, skip + length - le(head, 10, 2), comments));
  }
  return about.length < 42 ? null : joined([flacStart(about.subarray(8, 42), comments), ...packets]);
}

// ---------------------------------------------------------------- a minimal MP4 (ISO BMFF) writer

function writeM4a(entry: Uint8Array, timescale: number, samples: AudioSample[], tags?: SoundTags): Uint8Array {
  const duration = samples.reduce((n, s) => n + s.duration, 0);
  const dataSize = samples.reduce((n, s) => n + s.data.length, 0);

  // stts: runs of equal durations
  const runs: [number, number][] = [];
  for (const s of samples) {
    const last = runs[runs.length - 1];
    if (last && last[1] === s.duration) last[0]++;
    else runs.push([1, s.duration]);
  }

  const ftyp = box('ftyp', (() => {
    const w = new W();
    w.str('M4A ');
    w.u32(0x200);
    for (const b of ['M4A ', 'isom', 'iso2', 'mp41']) w.str(b);
    return w.done();
  })());

  const udta = tagBox(tags);
  const build = (chunkOffset: number) => {
    const mvhd = full('mvhd', 0, 0, (w) => {
      w.u32(0);
      w.u32(0);
      w.u32(timescale);
      w.u32(duration);
      w.u32(0x10000); // rate 1.0
      w.u16(0x100); // volume 1.0
      w.zeros(10);
      for (const m of UNITY) w.u32(m);
      w.zeros(24);
      w.u32(2); // next track id
    });
    const tkhd = full('tkhd', 0, 3, (w) => {
      w.u32(0);
      w.u32(0);
      w.u32(1); // track id
      w.u32(0);
      w.u32(duration);
      w.zeros(8);
      w.u16(0); // layer
      w.u16(1); // alternate group
      w.u16(0x100); // volume
      w.u16(0);
      for (const m of UNITY) w.u32(m);
      w.u32(0);
      w.u32(0);
    });
    const mdhd = full('mdhd', 0, 0, (w) => {
      w.u32(0);
      w.u32(0);
      w.u32(timescale);
      w.u32(duration);
      w.u16(0x55c4); // "und"
      w.u16(0);
    });
    const hdlr = full('hdlr', 0, 0, (w) => {
      w.u32(0);
      w.str('soun');
      w.zeros(12);
      w.str('SoundHandler\0');
    });
    const smhd = full('smhd', 0, 0, (w) => {
      w.u16(0);
      w.u16(0);
    });
    const dinf = box('dinf', full('dref', 0, 0, (w) => {
      w.u32(1);
      w.bytes(full('url ', 0, 1, () => undefined));
    }));
    const stsd = full('stsd', 0, 0, (w) => {
      w.u32(1);
      w.bytes(entry);
    });
    const stts = full('stts', 0, 0, (w) => {
      w.u32(runs.length);
      for (const [count, d] of runs) {
        w.u32(count);
        w.u32(d);
      }
    });
    const stsc = full('stsc', 0, 0, (w) => {
      w.u32(1);
      w.u32(1);
      w.u32(samples.length);
      w.u32(1);
    });
    const stsz = full('stsz', 0, 0, (w) => {
      w.u32(0);
      w.u32(samples.length);
      for (const s of samples) w.u32(s.data.length);
    });
    const stco = full('stco', 0, 0, (w) => {
      w.u32(1);
      w.u32(chunkOffset);
    });
    const stbl = box('stbl', stsd, stts, stsc, stsz, stco);
    const minf = box('minf', smhd, dinf, stbl);
    const mdia = box('mdia', mdhd, hdlr, minf);
    const trak = box('trak', tkhd, mdia);
    return udta ? box('moov', mvhd, trak, udta) : box('moov', mvhd, trak);
  };

  const moovSize = build(0).length;
  const moov = build(ftyp.length + moovSize + 8);
  const head = new W();
  head.bytes(ftyp);
  head.bytes(moov);
  head.u32(8 + dataSize);
  head.str('mdat');
  const top = head.done();
  const out = new Uint8Array(top.length + dataSize);
  out.set(top, 0);
  let at = top.length;
  for (const s of samples) {
    out.set(s.data, at);
    at += s.data.length;
  }
  return out;
}
