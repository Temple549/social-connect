import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishBlocker } from './publishing.ts';

const media = (type: 'image' | 'video', mimeType: string) => ({
  id: mimeType,
  type,
  mimeType,
  url: '',
  fileName: '',
  size: 1,
});
const jpeg = media('image', 'image/jpeg');

test('Instagram takes exactly one JPEG', () => {
  assert.equal(publishBlocker('instagram', 'Hi', [jpeg]), null);
  assert.ok(publishBlocker('instagram', 'Hi', []));
  assert.ok(publishBlocker('instagram', 'Hi', [jpeg, jpeg]));
  assert.ok(publishBlocker('instagram', 'Hi', [media('image', 'image/png')]));
});

test('Facebook takes text or one image, but not video or an empty post', () => {
  assert.equal(publishBlocker('facebook', 'Hi', []), null);
  assert.equal(publishBlocker('facebook', undefined, [jpeg]), null);
  assert.ok(publishBlocker('facebook', '  ', []));
  assert.ok(publishBlocker('facebook', 'Hi', [jpeg, jpeg]));
  assert.ok(publishBlocker('facebook', 'Hi', [media('video', 'video/mp4')]));
});
