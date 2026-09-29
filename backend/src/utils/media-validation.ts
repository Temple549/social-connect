const MEDIA_SIGNATURES: Record<string, (buffer: Buffer) => boolean> = {
  'image/jpeg': (buffer) => hasBytes(buffer, [0xff, 0xd8, 0xff]),
  'image/png': (buffer) => hasBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/webp': (buffer) => hasAscii(buffer, 'RIFF', 0) && hasAscii(buffer, 'WEBP', 8),
  'image/gif': (buffer) => hasAscii(buffer, 'GIF87a', 0) || hasAscii(buffer, 'GIF89a', 0),
  'video/mp4': isIsoBaseMediaFile,
  'video/quicktime': isIsoBaseMediaFile,
  'video/webm': (buffer) => hasBytes(buffer, [0x1a, 0x45, 0xdf, 0xa3]),
};

function hasBytes(buffer: Buffer, signature: number[], offset = 0): boolean {
  if (buffer.length < offset + signature.length) {
    return false;
  }

  return signature.every((value, index) => buffer[offset + index] === value);
}

function hasAscii(buffer: Buffer, value: string, offset: number): boolean {
  return buffer.length >= offset + value.length && buffer.toString('ascii', offset, offset + value.length) === value;
}

function isIsoBaseMediaFile(buffer: Buffer): boolean {
  return hasAscii(buffer, 'ftyp', 4);
}

export function matchesDeclaredMediaType(buffer: Buffer, mimeType: string): boolean {
  return MEDIA_SIGNATURES[mimeType]?.(buffer) ?? false;
}
