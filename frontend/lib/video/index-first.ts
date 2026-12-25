import { boxesIn, type Box, type Mp4File } from '@/lib/contracts';

/** The boxes that lead to the lists of addresses, and those lists. */
const ON_THE_WAY = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);

const contentOf = ({ start, headerSize }: Box) => start + headerSize;

/**
 * Phones write the index of a video at the end of the file, because only then they know it.
 * Instagram wants it at the front. Moving it changes nothing that is seen or heard: the index
 * holds the address of every piece, and those pieces move back by the size of the index.
 */
export async function moveIndexFirst(file: File, { boxes, index, isIndexFirst }: Mp4File): Promise<File> {
  if (isIndexFirst) return file;
  // The first box says what kind of file it is and must stay first
  const [kind] = boxes;
  const front = kind.type === 'ftyp' ? kind.size : 0;

  const bytes = new Uint8Array(await file.slice(index.start, index.start + index.size).arrayBuffer());
  const view = new DataView(bytes.buffer);
  // "Until the end of the file" would no longer be true
  if (view.getUint32(0) === 0) view.setUint32(0, index.size);
  const moved = (address: number) => (address >= front && address < index.start ? address + index.size : address);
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

  // Only names parts of the chosen file; it is not loaded
  return new File(
    [file.slice(0, front), bytes, file.slice(front, index.start), file.slice(index.start + index.size)],
    file.name,
    { type: file.type }
  );
}
