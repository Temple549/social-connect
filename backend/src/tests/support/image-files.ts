/** Small but real file headers. `rotation` is the EXIF mark phones write. */
export function jpeg(width: number, height: number, rotation?: number, order: 'II' | 'MM' = 'MM'): Buffer {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  if (rotation) {
    const little = order === 'II';
    const tiff = Buffer.alloc(26);
    const put16 = (value: number, at: number) => (little ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at));
    const put32 = (value: number, at: number) => (little ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at));
    tiff.write(order, 0, 'latin1');
    put16(42, 2);
    put32(8, 4);
    put16(1, 8);
    put16(0x0112, 10);
    put16(3, 12);
    put32(1, 14);
    put16(rotation, 18);
    parts.push(segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])));
  }
  const frame = Buffer.alloc(15);
  frame[0] = 8;
  frame.writeUInt16BE(height, 1);
  frame.writeUInt16BE(width, 3);
  parts.push(segment(0xdb, Buffer.alloc(65)), segment(0xc0, frame), Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}

export function segment(marker: number, body: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

export function png(width: number, height: number): Buffer {
  const file = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(file);
  file.write('IHDR', 12, 'latin1');
  file.writeUInt32BE(width, 16);
  file.writeUInt32BE(height, 20);
  return file;
}
