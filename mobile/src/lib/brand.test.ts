import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { APP_NAME } from './contracts/brand.ts';

test('the name under the icon and in the permission questions is the name of the product', () => {
  const { expo } = JSON.parse(readFileSync('app.json', 'utf8'));
  assert.equal(expo.name, APP_NAME);
  const questions: string[] = JSON.stringify(expo.plugins).match(/"[^"]*Permission":"[^"]*"/g) ?? [];
  assert.equal(questions.length, 3);
  for (const question of questions) assert.ok(question.includes(`"${APP_NAME} `), question);
});
