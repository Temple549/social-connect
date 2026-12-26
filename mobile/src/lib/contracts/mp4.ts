// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';

/**
 * Reads what matters about an MP4 or MOV file without loading it: only the index ("moov") and
 * the few bytes that lead there. The browser uses it to explain problems before uploading, the
 * server to find out for itself what has arrived.
 */
export const videoFactsSchema = z.object({
  /** In seconds. */
  duration: z.number().positive(),
  /** `h264` and `hevc`, or the four letters the file uses for anything else. */
  videoCodec: z.string(),
  /** `aac`, or the four letters of the file. Null for a video without sound. */
  audioCodec: z.string().nullable(),
  /** Pictures per second on average; null if unknown. */
  frameRate: z.number().positive().nullable(),
});
export type VideoFacts = z.infer<typeof videoFactsSchema>;

/** One part of the file. MP4 files are a row of such boxes, some with boxes inside. */
export interface Box {
  type: string;
  /** Position in the file, including the header. */
  start: number;
  size: number;
  headerSize: number;
}

export interface Mp4File {
  /** As people see the video, with any rotation applied. */
  width: number;
  height: number;
  video: VideoFacts;
  boxes: Box[];
  /** The box with all addresses. Players and Instagram want it before the pictures and sound. */
  index: Box;
  isIndexFirst: boolean;
}

/** Bytes from `start` up to, but not including, `end`. */
export type ReadBytes = (start: number, end: number) => Promise<Uint8Array>;

const MAX_BOXES = 1_000;
/** Two hours of video need about 10 MB. A larger one is not an index. */
const MAX_INDEX_BYTES = 32 * 1024 * 1024;

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const letters = (view: DataView, at: number) =>
  String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
/** Exact up to 2^53, which is far beyond any file here. */
const uint64 = (view: DataView, at: number) => view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);

/** The box that starts at `at`, or null if there is none that fits before `end`. */
function boxAt(view: DataView, at: number, end: number, start: number): Box | null {
  if (at + 8 > view.byteLength || at + 8 > end) return null;
  let size = view.getUint32(at);
  let headerSize = 8;
  if (size === 1) {
    if (at + 16 > view.byteLength) return null;
    size = uint64(view, at + 8);
    headerSize = 16;
  } else if (size === 0) {
    size = end - at;
  }
  return size >= headerSize && at + size <= end ? { type: letters(view, at + 4), start, size, headerSize } : null;
}

/** The boxes inside one part of the index. */
export function boxesIn(view: DataView, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  for (let at = from; at < to && boxes.length < MAX_BOXES; ) {
    const box = boxAt(view, at, to, at);
    if (!box) break;
    boxes.push(box);
    at += box.size;
  }
  return boxes;
}

const contentOf = ({ start, headerSize }: Box) => start + headerSize;
const endOf = ({ start, size }: Box) => start + size;

function childOf(view: DataView, parent: Box, ...path: string[]): Box | undefined {
  return path.reduce<Box | undefined>(
    (box, type) => box && boxesIn(view, contentOf(box), endOf(box)).find((child) => child.type === type),
    parent
  );
}

/** Time scale and length, in the version 0 or 1 layout that `mvhd` and `mdhd` share. */
function lengthIn(view: DataView, box: Box): number {
  const at = contentOf(box);
  const isLong = view.getUint8(at) === 1;
  const timescale = view.getUint32(at + (isLong ? 20 : 12));
  const length = isLong ? uint64(view, at + 24) : view.getUint32(at + 16);
  return timescale > 0 ? length / timescale : 0;
}

const CODECS: Record<string, string> = { avc1: 'h264', avc3: 'h264', hvc1: 'hevc', hev1: 'hevc', mp4a: 'aac' };

interface Track {
  kind: string;
  codec: string;
  seconds: number;
  frames: number;
  width: number;
  height: number;
}

function trackIn(view: DataView, box: Box): Track | null {
  const header = childOf(view, box, 'tkhd');
  const handler = childOf(view, box, 'mdia', 'hdlr');
  const media = childOf(view, box, 'mdia', 'mdhd');
  const table = childOf(view, box, 'mdia', 'minf', 'stbl');
  const formats = table && childOf(view, table, 'stsd');
  if (!header || !handler || !media || !table || !formats) return null;
  // Version, flags and count come before the first format
  const format = boxAt(view, contentOf(formats) + 8, endOf(formats), contentOf(formats) + 8);
  if (!format) return null;

  const at = contentOf(header) + (view.getUint8(contentOf(header)) === 1 ? 52 : 40);
  // The matrix turns the picture. Without a first and fifth number it stands on its side
  const isTurned = view.getInt32(at) === 0 && view.getInt32(at + 16) === 0;
  const [width, height] = [view.getUint32(at + 36) / 65_536, view.getUint32(at + 40) / 65_536];

  let frames = 0;
  const times = childOf(view, table, 'stts');
  if (times) {
    const entries = view.getUint32(contentOf(times) + 4);
    for (let n = 0, entry = contentOf(times) + 8; n < entries && entry + 8 <= endOf(times); n += 1, entry += 8) {
      frames += view.getUint32(entry);
    }
  }
  return {
    kind: letters(view, contentOf(handler) + 8),
    codec: CODECS[format.type] ?? format.type.trim(),
    seconds: lengthIn(view, media),
    frames,
    width: Math.round(isTurned ? height : width),
    height: Math.round(isTurned ? width : height),
  };
}

/** Everything the rules need to know, or null if this is no complete MP4 or MOV video. */
export async function readMp4(size: number, read: ReadBytes): Promise<Mp4File | null> {
  const boxes: Box[] = [];
  for (let start = 0; start < size && boxes.length < MAX_BOXES; ) {
    const box = boxAt(viewOf(await read(start, Math.min(start + 16, size))), 0, size - start, start);
    if (!box) return null;
    boxes.push(box);
    start += box.size;
  }
  const index = boxes.find(({ type }) => type === 'moov');
  const pictures = boxes.find(({ type }) => type === 'mdat');
  if (!index || !pictures || index.size > MAX_INDEX_BYTES) return null;

  try {
    const view = viewOf(await read(index.start, index.start + index.size));
    const root: Box = { ...index, start: 0 };
    const parts = boxesIn(view, contentOf(root), endOf(root));
    const header = parts.find(({ type }) => type === 'mvhd');
    const tracks = parts.filter(({ type }) => type === 'trak').flatMap((box) => trackIn(view, box) ?? []);
    const video = tracks.find(({ kind, width, height }) => kind === 'vide' && width > 0 && height > 0);
    const audio = tracks.find(({ kind }) => kind === 'soun');
    // A file in pieces, as some recorders write it, says in the index only where it starts
    const duration = Math.max(header ? lengthIn(view, header) : 0, video?.seconds ?? 0);
    if (!video || !(duration > 0) || video.frames === 0) return null;
    return {
      width: video.width,
      height: video.height,
      video: {
        duration: Math.round(duration * 1_000) / 1_000,
        videoCodec: video.codec,
        audioCodec: audio?.codec ?? null,
        frameRate: video.seconds > 0 ? Math.round((video.frames / video.seconds) * 100) / 100 : null,
      },
      boxes,
      index,
      isIndexFirst: index.start < pictures.start,
    };
  } catch (error) {
    // An address outside the index: the file is damaged
    if (error instanceof RangeError) return null;
    throw error;
  }
}
