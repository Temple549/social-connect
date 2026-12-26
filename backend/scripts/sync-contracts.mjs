// Copies the API contract into the frontend. With --check, only reports differences.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = join(root, 'backend', 'src', 'contracts');
const target = join(root, 'frontend', 'lib', 'contracts');
const header =
  '// GENERATED from backend/src/contracts by `npm run contracts:sync`. Do not edit here.\n\n';
const check = process.argv.includes('--check');

// Git may check files out with Windows line endings.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const list = (path) => {
  try {
    return readdirSync(path).filter((name) => name.endsWith('.ts'));
  } catch {
    return [];
  }
};

const wanted = new Map(list(source).map((name) => [name, header + read(join(source, name))]));
const present = list(target);
const changed = [...wanted].filter(
  ([name, text]) => !present.includes(name) || read(join(target, name)) !== text
);
const stale = present.filter((name) => !wanted.has(name));

if (check) {
  if (changed.length || stale.length) {
    console.error(
      `Frontend contracts are out of date: ${[...changed.map(([name]) => name), ...stale].join(', ')}.\n` +
        'Run "npm run contracts:sync" in backend/.'
    );
    process.exit(1);
  }
  console.log(`Frontend contracts match (${wanted.size} files).`);
} else {
  mkdirSync(target, { recursive: true });
  for (const [name, text] of changed) writeFileSync(join(target, name), text);
  for (const name of stale) rmSync(join(target, name));
  console.log(`Contracts synced: ${changed.length} updated, ${stale.length} removed.`);
}
