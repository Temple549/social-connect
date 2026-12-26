import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { metadata } from '@/app/layout';

// Exists only in a real build
vi.mock('next/font/google', () => ({ Inter: () => ({ className: '' }) }));

const root = join(__dirname, '..');
const filesIn = (folder: string): string[] =>
  readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css|svg)$/.test(file))
    .map((file) => join(folder, file));

it('Nothing people read has the old name', () => {
  expect(String(metadata.title)).toMatch(/^Sorowave/);
  const files = ['app', 'components', 'lib'].flatMap(filesIn);
  expect(files.length).toBeGreaterThan(80);
  const old = files.filter((file) => /social ?connect(?!["-])/i.test(readFileSync(join(root, file), 'utf8')));
  expect(old).toEqual([]);
});
