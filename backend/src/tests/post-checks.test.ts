import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPost, isPublishable, type CheckedPost, type Platform } from '../contracts';
import { imageDimensions } from '../utils/image-dimensions';
import { jpeg, png, segment } from './support/image-files';

const MB = 1024 * 1024;
const image = (changes: object = {}) =>
  ({ type: 'image' as const, mimeType: 'image/jpeg', size: MB, width: 1080, height: 1080, ...changes });
const check = (platform: Platform, post: Partial<CheckedPost>) =>
  checkPost(platform, { caption: 'Hello', media: [image()], ...post }).map(({ severity, code }) => `${severity} ${code}`);

test('a normal post fits both platforms', () => {
  for (const platform of ['facebook', 'instagram'] as const) assert.deepEqual(check(platform, {}), []);
  assert.deepEqual(check('facebook', { media: [] }), [], 'text alone is fine on Facebook');
  assert.deepEqual(check('instagram', { caption: null }), [], 'an image alone is fine on Instagram');
  assert.deepEqual(check('facebook', { caption: null }), []);
});

test('posts that can never be published are stopped', () => {
  const video = { ...image(), type: 'video' as const, mimeType: 'video/mp4' };
  const cases: Array<[Platform, Partial<CheckedPost>, string]> = [
    ['facebook', { caption: '  ', media: [] }, 'EMPTY_POST'],
    ['instagram', { media: [] }, 'IMAGE_REQUIRED'],
    ['facebook', { media: [image(), image()] }, 'TOO_MANY_FILES'],
    ['instagram', { media: [image(), image()] }, 'TOO_MANY_FILES'],
    ['facebook', { media: [video] }, 'VIDEO_NOT_SUPPORTED'],
    ['instagram', { media: [video] }, 'VIDEO_NOT_SUPPORTED'],
    ['facebook', { media: [image({ mimeType: 'image/webp' })] }, 'FORMAT_NOT_SUPPORTED'],
    ...['image/png', 'image/webp', 'image/gif'].map(
      (mimeType): [Platform, Partial<CheckedPost>, string] => ['instagram', { media: [image({ mimeType })] }, 'FORMAT_NOT_SUPPORTED']
    ),
  ];
  for (const [platform, post, code] of cases) assert.deepEqual(check(platform, post), [`stop ${code}`], `${platform} ${code}`);
});

test('Instagram limits hold exactly at their edge', () => {
  const shape = (width: number, height: number) => check('instagram', { media: [image({ width, height })] });
  assert.deepEqual(shape(1080, 1350), [], '4:5');
  assert.deepEqual(shape(1200, 628), [], 'sold as 1.91:1');
  assert.deepEqual(shape(1080, 566), []);
  assert.deepEqual(shape(3000, 4000), ['stop SHAPE_NOT_SUPPORTED'], 'an upright phone photo');
  assert.deepEqual(shape(1080, 1920), ['stop SHAPE_NOT_SUPPORTED'], 'a phone screenshot');
  assert.deepEqual(shape(2000, 1000), ['stop SHAPE_NOT_SUPPORTED']);

  const size = (bytes: number) => check('instagram', { media: [image({ size: bytes })] });
  assert.deepEqual(size(8 * MB), []);
  assert.deepEqual(size(8 * MB + 1), ['stop FILE_TOO_LARGE']);

  const tags = (mark: string, count: number) => ({ caption: Array.from({ length: count }, (_, n) => `${mark}name${n}`).join(' ') });
  assert.deepEqual(check('instagram', tags('#', 30)), []);
  assert.deepEqual(check('instagram', tags('#', 31)), ['stop TOO_MANY_HASHTAGS']);
  assert.deepEqual(check('instagram', tags('@', 20)), []);
  assert.deepEqual(check('instagram', tags('@', 21)), ['stop TOO_MANY_MENTIONS']);
  assert.deepEqual(check('facebook', tags('#', 31)), [], 'Meta documents no such limit for Facebook');
});

test('Instagram is judged by its copy, Facebook by the original', () => {
  const copy = { size: MB, width: 1440, height: 1800 };
  const tallPng = image({ mimeType: 'image/png', size: 9 * MB, width: 3000, height: 9000, instagram: copy });
  assert.deepEqual(check('instagram', { media: [tallPng] }), []);
  assert.deepEqual(check('facebook', { media: [tallPng] }), ['warning PNG_MAY_LOOK_PIXELATED']);
  assert.deepEqual(check('instagram', { media: [{ ...tallPng, instagram: { ...copy, height: 4000 } }] }), ['stop SHAPE_NOT_SUPPORTED']);
  assert.deepEqual(check('instagram', { media: [{ ...tallPng, instagram: null }] }), ['stop FORMAT_NOT_SUPPORTED']);
  assert.deepEqual(check('instagram', { media: [tallPng, image()] }), ['stop TOO_MANY_FILES']);

  const advice = (file: object) => checkPost('instagram', { caption: null, media: [image(file)] })[0].message;
  assert.match(advice({ mimeType: 'image/png' }), /Fit for Instagram/);
  assert.match(advice({ width: 3000, height: 4000 }), /Fit for Instagram/);
  assert.match(advice({ mimeType: 'image/gif' }), /Upload a JPEG instead/, 'a GIF cannot be fitted here');
});

test('only clear hashtags and mentions are counted', () => {
  const many = (text: string) => check('instagram', { caption: `${text} `.repeat(40) });
  for (const text of ['#1', '# word', 'a#b', 'me@example.com', '@ home', 'https://x.co/#part', '&#39;']) {
    assert.deepEqual(many(text), [], text);
  }
  for (const text of ['#Ọjà', '#new', '(#new)', '#2026sale']) assert.deepEqual(many(text), ['stop TOO_MANY_HASHTAGS'], text);
  assert.deepEqual(many('(@ada.obi)'), ['stop TOO_MANY_MENTIONS']);
});

test('what is doubtful warns and does not stop', () => {
  const cases: Array<[Platform, object, string]> = [
    ['instagram', { width: 319, height: 319 }, 'IMAGE_WILL_BE_ENLARGED'],
    ['instagram', { width: null, height: null }, 'IMAGE_SIZE_UNKNOWN'],
    ['facebook', { mimeType: 'image/png', size: MB + 1 }, 'PNG_MAY_LOOK_PIXELATED'],
  ];
  for (const [platform, file, code] of cases) {
    const issues = checkPost(platform, { caption: 'x', media: [image(file)] });
    assert.deepEqual(issues.map((issue) => [issue.code, issue.severity, issue.platform]), [[code, 'warning', platform]]);
    assert.equal(isPublishable(issues), true);
  }
  assert.deepEqual(check('instagram', { media: [image({ width: 320, height: 320 })] }), []);
  assert.deepEqual(check('facebook', { media: [image({ mimeType: 'image/png' })] }), []);
});

test('sizes are read as people see the image, including the rotation phones record', () => {
  const size = (buffer: Buffer, type = 'image/jpeg') => {
    const found = imageDimensions(buffer, type);
    return found && [found.width, found.height];
  };
  assert.deepEqual(size(jpeg(4000, 3000)), [4000, 3000]);
  for (const order of ['II', 'MM'] as const) {
    for (const [mark, expected] of [[1, [4000, 3000]], [3, [4000, 3000]], [6, [3000, 4000]], [8, [3000, 4000]]] as const) {
      assert.deepEqual(size(jpeg(4000, 3000, mark, order)), expected, `${order} ${mark}`);
    }
  }
  assert.deepEqual(size(png(640, 480), 'image/png'), [640, 480]);
  assert.deepEqual(size(Buffer.from('GIF89a\x40\x01\xc8\x00', 'latin1'), 'image/gif'), [320, 200]);
});

test('broken or hostile files give no size, quickly', () => {
  const start = Buffer.from([0xff, 0xd8]);
  const exif = (body: Buffer) => Buffer.concat([start, segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), body]))]);
  const files = [
    Buffer.alloc(0), start, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff]),
    Buffer.concat([start, Buffer.alloc(10 * MB)]), Buffer.concat([start, Buffer.alloc(10 * MB, 0xff)]), jpeg(4000, 3000).subarray(0, 75),
    exif(Buffer.from('MM')), exif(Buffer.from([0x4d, 0x4d, 0, 42, 0xff, 0xff, 0xff, 0xff])), exif(Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0, 0xff, 0xff, 1])),
    jpeg(0, 0),
  ];
  const began = Date.now();
  for (const [index, file] of files.entries()) assert.equal(imageDimensions(file, 'image/jpeg'), null, `file ${index}`);
  assert.equal(imageDimensions(png(5, 5).subarray(0, 20), 'image/png'), null);
  assert.equal(imageDimensions(Buffer.alloc(100), 'video/mp4'), null);
  assert.ok(Date.now() - began < 1_000);
});
