/**
 * Videos for tests. Two are real: made by Windows' own encoders on 2026-12-25, with pictures and
 * sound left out (zeros) and everything else as it was. The others are built box by box.
 */
import { inflateSync } from 'node:zlib';

const PHONE = {
  size: 2071105,
  front: 79,
  parts: [
    'eNrVl0tsVFUYx3/3zKPT97S0pVQIYCDtwjZDrQYUTLFKqpEQAuIDNkPvFCbM7TS9d5qgxIwuwIVBjGJciNGwABfEjQsSNiYYE8XEJsRoxGAwoA',
    'VN7YvyKh05935DL20pYDDRk55+93zne5/v/E8L1HY6O7ut7pZmAKu7ZVnSTltAfSaTNLccilxr3vtk6HA8UfZN0f73geJHm5qbYiuaY7GmGAvf',
    '6rfMuIM3olBaZ6XTvUDK6t1uaubvG3d+qydkYqjjBRjon8lxy2L6upVZRwBCfU5PfAewxdnh+jQmfYo17ZfZ/czkN7gcCrJ6FUpZZjIOLLLMmf',
    'N6/ktXrXG7merJ2+hNmgm/zU1JM5Fuj3eZqYSWCc21kl2dQFWv5QXuk11ienvzzZ5Epy/EkkxPapH3HfzBdramgIO2Y5s+mXfjvR3LbpMmweUF',
    'WdrBna5E0epNbYva0maya9vMRa7N5YBV8d6ONmMtDbkzLK1fS8P+jysYOjdYoU/B0L9W9reqn1tp/OrU6cuPt+3eaBBqGFjpFrDddhxbzOmzaI',
    'RAvy+8O62bZL3LduwO4RXKfpHQgI8X9PEjPn6hj1/q45f5+JU+/hzRN0CN2o79iq8sR2HNTgisgfBciByFQArU26BeBrUO1HOgnvl36dJXIfY1',
    'xE7cBZXv9Z9A+chd6kzR/Uf0PumufQ2qqv878Xbug8AY1H82u/76DRBd/f+pc56yxXY60tLv+i6sg92fw7GPYGAVqul7gi3HCT92kEjrXoqq11',
    'FS9wdli/cQrX+JysbNVKk3qYk0UFsWpq5qK/PnvceCgc0aVmzHzmOCkvv2OoTfmQXPlSf9RW4adN/TOxJuvD2eH8sS3JabCc/tdKbLb2VDOtNl',
    '+vD8R8HzqO3h+T1geehDwXJzCpZvtLpb4tNSUvqxdUPVI5awTbeQgWw2u1CjXzabrWqtJgxqwJ2hbDarKvaFDeUV/iYY6+e4zsNLajum8d3R4A',
    'Pd/EGV+wCyRN6jXbcCpNbX4qoMVBGoClDFNwCyHFRY+DVCC0AFQM3xvo0cKB3DFTCugTHu7bv8CKhKsaFlRkGFwLgu86rojXtrN4ag+GDSn5ZR',
    'SmQnRHcC1BJQz4q+tjUIxrDIXBS5vySuYc+2MeZNN4cCL18to5jiPyB5aBuXJS/l5eGWdszLz81JiXyp5KEk7uHJ+F39oMRd6MWtPgDjDBg/gf',
    'EbGOfB6AdjCIxzEmu/l5fr65zUYUjoqFdn135O8s7vjUnNBz1/rm6h7AfuUveq6FzyUZ3nd6BeAOMUGH+C8avYG5L8SyVPbWPE5+e65DQudTQm',
    '5W72UrHvzINev7j7Uc+/G2duio/hSR+qVupfLL2Wkxguib0EqBVgXJDaa3pWYh+SXhr1xTsh+tfE3hWJqUL6akTsRr0+yefi8vLXUHrRPcMJ39',
    'mNyH1TvlqUSC9LTuoIqIfAOH1D7g3hn9BYC8ZJ6ZMBob9IDufF/kWpWb4GQxLz/eiNO+nmfHdKz5NevFMfqu01cOAA9D2Bip4kWHOM8PxDRB7c',
    'Q+GlTym+/jBlqo9ooUVl+SrmnO2l+sJTzB0sYd7FCzww3s6CviMsdI4AT2dMR2PwI1bCyWPxYv/DYJnJnql/NEeSKVv/ZxR50emJ/w2z0SlK',
  ],
};
const HEVC = {
  size: 1438727,
  front: 79,
  parts: [
    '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',
  ],
};

function restore({ size, front, parts }: typeof PHONE): Buffer {
  const kept = inflateSync(Buffer.from(parts.join(''), 'base64'));
  const file = Buffer.alloc(size);
  kept.copy(file, 0, 0, front);
  kept.copy(file, size - (kept.length - front), front);
  return file;
}

/** 1080 x 1920, 6 seconds, H.264 and AAC, 2 MB. Its index stands at the end, as phones write it. */
export const phoneVideo = (): Buffer => restore(PHONE);
/** The same in HEVC, which newer phones use. */
export const hevcVideo = (): Buffer => restore(HEVC);

const box = (type: string, ...content: Buffer[]): Buffer => {
  const size = 8 + content.reduce((sum, { length }) => sum + length, 0);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(size);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, ...content]);
};
const numbers = (...values: number[]): Buffer => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => buffer.writeUInt32BE(value >>> 0, index * 4));
  return buffer;
};
/** The same with a size of 64 bits, which files over 4 GB need and some programs always write. */
export const longBox = (type: string, content: Buffer): Buffer => {
  const header = Buffer.alloc(16);
  header.writeUInt32BE(1);
  header.write(type, 4, 'latin1');
  header.writeBigUInt64BE(BigInt(16 + content.length), 8);
  return Buffer.concat([header, content]);
};

export interface MadeVideo {
  seconds?: number;
  width?: number;
  height?: number;
  /** Filmed upright but stored lying, with a mark to turn it: what phones do. */
  isTurned?: boolean;
  video?: string;
  audio?: string | null;
  frames?: number;
  /** The newer layout with 64 bit times. */
  isLong?: boolean;
  isIndexFirst?: boolean;
  bytes?: number;
}

/** A file with the boxes that matter, and nothing one could watch. */
export function madeVideo({
  seconds = 10, width = 1080, height = 1920, isTurned = false, video = 'avc1', audio = 'mp4a',
  frames = Math.round(seconds * 30), isLong = false, isIndexFirst = false, bytes = 1_000,
}: MadeVideo = {}): Buffer {
  const scale = 600;
  const length = Math.round(seconds * scale);
  const times = () => (isLong ? numbers(1 << 24, 0, 0, 0, 0, scale, 0, length, 0) : numbers(0, 0, 0, scale, length, 0));
  const track = (kind: string, format: string, size: [number, number], count: number) =>
    box(
      'trak',
      box(
        'tkhd',
        isLong ? numbers(1 << 24, 0, 0, 0, 0, 1, 0, 0, length) : numbers(0, 0, 0, 1, 0, length),
        numbers(0, 0, 0, 0),
        isTurned && kind === 'vide' ? numbers(0, 65_536, 0, -65_536, 0, 0, 0, 0, 0x40000000) : numbers(65_536, 0, 0, 0, 65_536, 0, 0, 0, 0x40000000),
        numbers(size[0] * 65_536, size[1] * 65_536)
      ),
      box(
        'mdia',
        box('mdhd', times()),
        box('hdlr', numbers(0, 0), Buffer.from(kind), numbers(0, 0, 0)),
        box('minf', box('stbl', box('stsd', numbers(0, 1), box(format, numbers(0, 0))), box('stts', count > 0 ? numbers(0, 1, count, 20) : numbers(0, 0))))
      )
    );
  const stored: [number, number] = isTurned ? [height, width] : [width, height];
  const index = box(
    'moov',
    box('mvhd', times()),
    ...(audio ? [track('soun', audio, [0, 0], 100)] : []),
    track('vide', video, stored, frames)
  );
  const start = box('ftyp', Buffer.from('isom'), numbers(512), Buffer.from('isommp42'));
  const pictures = box('mdat', Buffer.alloc(bytes));
  return Buffer.concat(isIndexFirst ? [start, index, pictures] : [start, pictures, index]);
}
