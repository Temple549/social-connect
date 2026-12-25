/** Reading videos without loading them: real files, unusual ones and broken ones. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPost, readMp4, type Mp4File, type Platform } from '../contracts';
import { hevcVideo, longBox, madeVideo, phoneVideo, type MadeVideo } from './support/video-files';

let bytesRead = 0;
const look = (file: Buffer): Promise<Mp4File | null> => {
  bytesRead = 0;
  return readMp4(file.length, async (start, end) => {
    assert.ok(start >= 0 && end <= file.length && start < end, `${start} to ${end}`);
    bytesRead += end - start;
    return file.subarray(start, end);
  });
};

test('real videos of today are understood, from a few kilobytes', async () => {
  const phone = (await look(phoneVideo()))!;
  assert.deepEqual([phone.width, phone.height, phone.isIndexFirst], [1080, 1920, false]);
  assert.deepEqual(phone.video, { duration: 6.033, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30.5 });
  assert.ok(bytesRead < 5_000, `${bytesRead} of ${phoneVideo().length}`);
  assert.deepEqual((await look(hevcVideo()))!.video, { duration: 6.033, videoCodec: 'hevc', audioCodec: 'aac', frameRate: 30.5 });
});

test('size, rotation, length and formats, in both layouts', async () => {
  const cases: Array<[MadeVideo, Partial<Mp4File>, Partial<Mp4File['video']>]> = [
    [{}, { width: 1080, height: 1920, isIndexFirst: false }, { duration: 10, frameRate: 30 }],
    [{ isTurned: true }, { width: 1080, height: 1920 }, {}],
    [{ isLong: true, seconds: 3_700 }, { width: 1080, height: 1920 }, { duration: 3_700 }],
    [{ isIndexFirst: true, audio: null }, { isIndexFirst: true }, { audioCodec: null }],
    [{ video: 'hev1', audio: 'lpcm' }, {}, { videoCodec: 'hevc', audioCodec: 'lpcm' }],
    [{ video: 'vp09', frames: 150 }, {}, { videoCodec: 'vp09', frameRate: 15 }],
  ];
  for (const [changes, file, video] of cases) {
    const found = await look(madeVideo(changes));
    assert.ok(found, JSON.stringify(changes));
    for (const [name, value] of Object.entries(file)) assert.deepEqual(found[name as keyof Mp4File], value, `${JSON.stringify(changes)} ${name}`);
    for (const [name, value] of Object.entries(video)) assert.deepEqual(found.video[name as 'duration'], value, `${JSON.stringify(changes)} ${name}`);
  }
});

test('boxes with long sizes, unknown boxes and a last box without size are read', async () => {
  const whole = madeVideo({ isIndexFirst: true });
  const pictures = whole.length - 1_008;
  const long = Buffer.concat([whole.subarray(0, pictures), longBox('free', Buffer.alloc(50)), longBox('mdat', Buffer.alloc(1_000))]);
  assert.deepEqual((await look(long))!.boxes.map(({ type }) => type), ['ftyp', 'moov', 'free', 'mdat']);
  const open = Buffer.from(whole);
  open.writeUInt32BE(0, pictures); // "Until the end of the file"
  assert.equal((await look(open))!.width, 1080);
});

test('what is no complete video is refused, and nothing hangs or fails', async () => {
  const good = madeVideo({ isIndexFirst: true });
  const without = (type: string) => { const file = Buffer.from(good); file.write('free', file.indexOf(type), 'latin1'); return file; };
  const broken: Array<[string, Buffer]> = [
    ['empty', Buffer.alloc(0)],
    ['a picture', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)])],
    ['a text', Buffer.from('this is no video at all, only some words in a file')],
    ['zeros', Buffer.alloc(5_000)],
    ['no index', without('moov')],
    ['no pictures', without('mdat')],
    ['only sound', without('vide')],
    ['no time', madeVideo({ seconds: 0, frames: 0 })],
    ['in pieces, as recorders write it', madeVideo({ frames: 0 })],
    ['cut off in the index', madeVideo().subarray(0, 1_200)],
    ['cut off in the pictures', good.subarray(0, good.length - 300)],
  ];
  for (const [name, file] of broken) assert.equal(await look(file), null, name);

  // Any damage: an answer, never an error or an endless loop
  const index = good.indexOf('moov') - 4;
  for (let at = 0; at < index + 700; at += 1) {
    for (const value of [0x00, 0x01, 0x7f, 0xff]) {
      const damaged = Buffer.from(good);
      damaged[at] = value;
      await look(damaged);
    }
  }
});

test('each platform says what does not fit, in words that help', () => {
  const codes = (platform: Platform, changes: object = {}, video: object | null = {}) =>
    checkPost(platform, {
      caption: 'Text',
      media: [{
        type: 'video', mimeType: 'video/mp4', size: 5_000_000, width: 1080, height: 1920,
        video: video && { duration: 10, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30, ...video }, ...changes,
      }],
    }).map(({ severity, code }) => `${severity} ${code}`);
  const cases: Array<[string[], string[], object?, (object | null)?]> = [
    [[], []],
    [[], [], { mimeType: 'video/quicktime' }, { videoCodec: 'hevc', audioCodec: null, frameRate: 59.94 }],
    [[], [], {}, { frameRate: 23.98 }],
    [[], ['stop VIDEO_TOO_SHORT'], {}, { duration: 2.9 }],
    [[], [], {}, { duration: 3 }],
    [['stop VIDEO_TOO_SHORT'], ['stop VIDEO_TOO_SHORT'], {}, { duration: 0.5 }],
    [[], ['stop VIDEO_TOO_LONG'], {}, { duration: 901 }],
    [['warning VIDEO_MAY_BE_REFUSED'], ['stop VIDEO_TOO_LONG'], {}, { duration: 1_201 }],
    [['stop VIDEO_TOO_LONG'], ['stop VIDEO_TOO_LONG'], {}, { duration: 2_401 }],
    [[], ['stop VIDEO_TOO_WIDE'], { width: 2160, height: 3840 }],
    [[], ['warning VIDEO_NOT_UPRIGHT'], { width: 1920, height: 1080 }],
    [[], ['stop VIDEO_FORMAT_NOT_SUPPORTED'], {}, { videoCodec: 'vp09' }],
    [[], ['warning VIDEO_MAY_BE_REFUSED'], {}, { audioCodec: 'lpcm' }],
    [[], ['warning VIDEO_MAY_BE_REFUSED'], {}, { frameRate: 12 }],
    [['stop VIDEO_FORMAT_NOT_SUPPORTED'], ['stop VIDEO_FORMAT_NOT_SUPPORTED'], { mimeType: 'video/webm' }],
    [['stop VIDEO_UNREADABLE'], ['stop VIDEO_UNREADABLE'], {}, null],
  ];
  for (const [facebook, instagram, changes, video] of cases) {
    assert.deepEqual([codes('facebook', changes, video), codes('instagram', changes, video)], [facebook, instagram], JSON.stringify([changes, video]));
  }
  const [tooLong] = checkPost('instagram', { caption: null, media: [{ type: 'video', mimeType: 'video/mp4', size: 1, width: 1, height: 2, video: { duration: 1_000, videoCodec: 'h264', audioCodec: null, frameRate: 30 } }] });
  assert.equal(tooLong.message, 'Instagram videos can last at most 15 minutes. This one lasts 16:40.');
});
