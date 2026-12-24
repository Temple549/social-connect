import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsFor, mediaBlocker, permissionBlocker } from './publishing.ts';

const jpeg = { type: 'image', mimeType: 'image/jpeg' } as const;
const png = { type: 'image', mimeType: 'image/png' } as const;
const video = { type: 'video', mimeType: 'video/mp4' } as const;

test('Instagram takes exactly one JPEG', () => {
  assert.equal(mediaBlocker('instagram', 'Hi', [jpeg]), null);
  assert.ok(mediaBlocker('instagram', 'Hi', []));
  assert.ok(mediaBlocker('instagram', 'Hi', [jpeg, jpeg]));
  assert.ok(mediaBlocker('instagram', 'Hi', [png]));
});

test('Facebook takes text or one image, but not video or an empty post', () => {
  assert.equal(mediaBlocker('facebook', 'Hi', []), null);
  assert.equal(mediaBlocker('facebook', null, [jpeg]), null);
  assert.ok(mediaBlocker('facebook', '  ', []));
  assert.ok(mediaBlocker('facebook', 'Hi', [jpeg, jpeg]));
  assert.ok(mediaBlocker('facebook', 'Hi', [video]));
});

test('only a permission known to be missing blocks publishing', () => {
  const capabilities = { publish: true, comments: true, insights: true };
  assert.equal(permissionBlocker({ capabilities: null }), null);
  assert.equal(permissionBlocker({ capabilities }), null);
  assert.ok(permissionBlocker({ capabilities: { ...capabilities, publish: false } }));
});

test('a post that is out, or may be, cannot be edited, rescheduled or deleted', () => {
  for (const status of ['publishing', 'published', 'needs_review'] as const) {
    assert.deepEqual(Object.values(actionsFor(status)), [false, false, false, false]);
  }
  assert.ok(actionsFor('scheduled').canCancel);
  assert.ok(!actionsFor('scheduled').canEdit);
  assert.ok(actionsFor('failed').canSchedule);
});
