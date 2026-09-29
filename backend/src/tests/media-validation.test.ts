import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesDeclaredMediaType } from '../utils/media-validation';

const validHeaders = [
  ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00])],
  ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['image/webp', createContainerHeader('RIFF', 'WEBP')],
  ['image/gif', Buffer.from('GIF89a')],
  ['video/mp4', createFtypHeader()],
  ['video/quicktime', createFtypHeader()],
  ['video/webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3])],
] as const;

function createContainerHeader(prefix: string, suffix: string): Buffer {
  const buffer = Buffer.alloc(12);
  buffer.write(prefix, 0, 'ascii');
  buffer.write(suffix, 8, 'ascii');
  return buffer;
}

function createFtypHeader(): Buffer {
  const buffer = Buffer.alloc(12);
  buffer.write('ftyp', 4, 'ascii');
  return buffer;
}

test('accepts the signature for every supported declared media type', () => {
  for (const [mimeType, buffer] of validHeaders) {
    assert.equal(matchesDeclaredMediaType(buffer, mimeType), true, mimeType);
  }
});

test('rejects a buffer whose signature does not match the declared MIME type', () => {
  assert.equal(matchesDeclaredMediaType(Buffer.from('not an image'), 'image/jpeg'), false);
  assert.equal(matchesDeclaredMediaType(validHeaders[0][1], 'image/png'), false);
  assert.equal(matchesDeclaredMediaType(validHeaders[0][1], 'application/octet-stream'), false);
});
