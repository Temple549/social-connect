import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hevcVideo, madeVideo, phoneVideo } from '../../../../backend/src/tests/support/video-files.ts';
import { readMp4 } from '../contracts/mp4.ts';
import { moveIndexFirst, type Bytes } from './index-first.ts';

const open = (file: Uint8Array): Bytes => ({
  size: file.length,
  read: async (start, end) => file.subarray(start, end),
});

/** Where the pieces of picture and sound start, as the index says. */
const addressesIn = (file: Buffer): number[] => {
  const found: number[] = [];
  for (let at = file.indexOf('stco'); at >= 0; at = file.indexOf('stco', at + 4)) {
    const count = file.readUInt32BE(at + 8);
    for (let n = 0; n < count; n += 1) found.push(file.readUInt32BE(at + 12 + n * 4));
  }
  return found;
};

for (const [name, original] of [
  ['H.264', phoneVideo()],
  ['HEVC', hevcVideo()],
] as const) {
  test(`${name}: the index moves to the front and still points at the same pieces`, async () => {
    // Every byte of the pieces says where it was
    const found = await readMp4(original.length, open(original).read);
    assert.ok(found && !found.isIndexFirst);
    const { index } = found;
    const marked = Buffer.from(original);
    const old = addressesIn(marked.subarray(index.start, index.start + index.size));
    old.forEach((address, n) => marked.writeUInt32BE(n + 1, address));

    const moved = await moveIndexFirst(open(marked), found);
    const again = await readMp4(moved.size, moved.read);
    assert.equal(again?.isIndexFirst, true);
    assert.deepEqual(again?.video, found.video);

    // Read as it is sent: in parts that do not respect any border
    const parts: Uint8Array[] = [];
    for (let at = 0; at < moved.size; at += 70_001) {
      parts.push(await moved.read(at, Math.min(at + 70_001, moved.size)));
    }
    const sent = Buffer.concat(parts);
    assert.equal(sent.length, original.length);
    const start = again!.index.start;
    const now = addressesIn(sent.subarray(start, start + again!.index.size));
    assert.ok(now.length > 0);
    assert.deepEqual(now.map((address) => sent.readUInt32BE(address)), now.map((_, n) => n + 1));
  });
}

test('a file that is in order already is left alone', async () => {
  const file = open(madeVideo({ isIndexFirst: true }));
  const found = await readMp4(file.size, file.read);
  assert.equal(await moveIndexFirst(file, found!), file);
});
