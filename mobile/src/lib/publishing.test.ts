import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsFor, permissionBlocker } from './publishing.ts';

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
