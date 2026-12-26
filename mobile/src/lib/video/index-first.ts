import { boxesIn, type Box, type Mp4File, type ReadBytes } from '../contracts/mp4.ts';

/** A file that is read piece by piece, because a video does not fit into a phone's memory. */
export interface Bytes {
  size: number;
  read: ReadBytes;
}

/** The boxes that lead to the lists of addresses, and those lists. */
const ON_THE_WAY = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

const contentOf = ({ start, headerSize }: Box) => start + headerSize;

/** The index with every address corrected for its new place behind the first `front` bytes. */
async function movedIndex(file: Bytes, index: Box, front: number): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.read(index.start, index.start + index.size));
  const view = new DataView(bytes.buffer);
  // "Until the end of the file" would no longer be true
  if (view.getUint32(0) === 0) view.setUint32(0, index.size);
  const moved = (address: number) =>
    address >= front && address < index.start ? address + index.size : address;

  const correct = (box: Box) => {
    if (ON_THE_WAY.has(box.type)) {
      boxesIn(view, contentOf(box), box.start + box.size).forEach(correct);
      return;
    }
    if (box.type !== 'stco' && box.type !== 'co64') return;
    const width = box.type === 'stco' ? 4 : 8;
    const count = view.getUint32(contentOf(box) + 4);
    for (let n = 0, at = contentOf(box) + 8; n < count; n += 1, at += width) {
      if (width === 4) {
        view.setUint32(at, moved(view.getUint32(at)));
      } else {
        const address = moved(view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4));
        view.setUint32(at, Math.floor(address / 2 ** 32));
        view.setUint32(at + 4, address % 2 ** 32);
      }
    }
  };
  correct({ ...index, start: 0 });
  return bytes;
}

/**
 * Phones write the index of a video at the end of the file; Instagram wants it at the front. This
 * describes the file in the new order, without writing it. The web app does the same in
 * `frontend/lib/video/index-first.ts`.
 */
export async function moveIndexFirst(
  file: Bytes,
  { boxes, index, isIndexFirst }: Mp4File
): Promise<Bytes> {
  if (isIndexFirst) return file;
  // The first box says what kind of file it is and must stay first
  const front = boxes[0].type === 'ftyp' ? boxes[0].size : 0;
  const head = await movedIndex(file, index, front);

  const inFile = (from: number, to: number) => ({
    size: to - from,
    read: (start: number, end: number) => file.read(from + start, from + end),
  });
  const pieces: Bytes[] = [
    inFile(0, front),
    { size: head.length, read: async (start, end) => head.subarray(start, end) },
    inFile(front, index.start),
    inFile(index.start + index.size, file.size),
  ];

  return {
    size: file.size,
    async read(start, end) {
      const result = new Uint8Array(end - start);
      let at = 0;
      for (const piece of pieces) {
        const from = Math.max(start, at);
        const to = Math.min(end, at + piece.size);
        if (from < to) result.set(await piece.read(from - at, to - at), from - start);
        at += piece.size;
      }
      return result;
    },
  };
}
