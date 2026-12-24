import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsFor, cropForInstagram, permissionBlocker } from './publishing.ts';

test('a crop is centred, inside the photo, and a shape Instagram accepts', () => {
  for (const [width, height] of [[3024, 4032], [1080, 1920], [4000, 1000], [1537, 2049]]) {
    const crop = cropForInstagram({ width, height });
    const ratio = crop.width / crop.height;
    assert.ok(ratio >= 0.8 && ratio <= 1.92, `${width}x${height} became ${ratio}`);
    assert.ok(crop.originX * 2 + crop.width <= width && crop.originY * 2 + crop.height <= height);
  }
  assert.deepEqual(cropForInstagram({ width: 1080, height: 1080 }), {
    originX: 0, originY: 0, width: 1080, height: 1080,
  });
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
