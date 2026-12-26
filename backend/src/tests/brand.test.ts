import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { APP_NAME } from '../contracts';

test('nothing the server writes to people has the old name', () => {
  assert.equal(APP_NAME, 'Sorowave');
  const root = join(__dirname, '..');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.js') && !file.startsWith('tests'));
  assert.ok(files.length > 100, String(files.length));
  const old = files.filter((file) => /Social ?Connect|socialconnect\.com/.test(readFileSync(join(root, file), 'utf8')));
  assert.deepEqual(old, []);
});
