import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTooOld } from './app-version.ts';

test('versions are compared as numbers', () => {
  assert.equal(isTooOld('1.0.0', '1.0.0'), false);
  assert.equal(isTooOld('1.9.0', '1.10.0'), true);
  assert.equal(isTooOld('1.10.0', '1.9.9'), false);
  assert.equal(isTooOld('1.9.9', '2.0.0'), true);
  assert.equal(isTooOld('2.0.0', '1.99.99'), false);
  assert.equal(isTooOld('1.0.1', '1.0.2'), true);
});

test('nobody is locked out by an answer that cannot be read', () => {
  for (const nonsense of [undefined, null, '', '2', '2.0', 'v2.0.0', '2.0.0-beta', 2, {}]) {
    assert.equal(isTooOld('1.0.0', nonsense), false);
    assert.equal(isTooOld(nonsense, '2.0.0'), false);
  }
});
