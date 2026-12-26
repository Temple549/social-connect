export interface Dimensions {
  width: number;
  height: number;
}

const ORIENTATION_TAG = 0x0112;

/** The EXIF rotation mark in a JPEG's APP1 segment, 1 to 8. */
function orientationIn(segment: Buffer): number | undefined {
  if (segment.toString('latin1', 0, 6) !== 'Exif\0\0') return undefined;
  const tiff = segment.subarray(6);
  const byteOrder = tiff.toString('latin1', 0, 2);
  if (tiff.length < 8 || (byteOrder !== 'II' && byteOrder !== 'MM')) return undefined;
  const little = byteOrder === 'II';
  const uint16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));

  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return undefined;
  const entries = uint16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) return undefined;
    if (uint16(entry) === ORIENTATION_TAG) return uint16(entry + 8);
  }
  return undefined;
}

/** Read a JPEG's segments up to the one with its size. Every step moves forward. */
function jpegDimensions(buffer: Buffer): Dimensions | null {
  let orientation: number | undefined;
  let position = 2;
  while (position + 4 <= buffer.length) {
    if (buffer[position] !== 0xff) return null;
    const marker = buffer[position + 1];
    if (marker === 0xff) {
      position += 1; // Padding
      continue;
    }
    const length = buffer.readUInt16BE(position + 2);
    const end = position + 2 + length;
    if (length < 2 || end > buffer.length) return null;

    if (marker === 0xe1) {
      orientation ??= orientationIn(buffer.subarray(position + 4, end));
    }
    // Start of frame. C4, C8 and CC lie in the same range but mean something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 7) return null;
      const height = buffer.readUInt16BE(position + 5);
      const width = buffer.readUInt16BE(position + 7);
      // Marks 5 to 8 turn the image on its side, as phones do for upright photos.
      return orientation !== undefined && orientation >= 5 && orientation <= 8
        ? { width: height, height: width }
        : { width, height };
    }
    position = end;
  }
  return null;
}

/** The size of an image as people see it, read from the file itself. Null if it cannot be told. */
export function imageDimensions(buffer: Buffer, mimeType: string): Dimensions | null {
  let size: Dimensions | null = null;
  if (mimeType === 'image/jpeg') size = jpegDimensions(buffer);
  if (mimeType === 'image/png' && buffer.length >= 24) {
    size = { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (mimeType === 'image/gif' && buffer.length >= 10) {
    size = { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  }
  return size && size.width > 0 && size.height > 0 ? size : null;
}
