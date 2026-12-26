// Copies the API contract from the backend, and shared logic from the web app, into the app.
// With --check, only reports differences.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(app, '..', 'backend', 'src');
const target = join(app, 'src', 'lib', 'contracts');
const header = '// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.\n\n';
const webHeader = '// GENERATED from frontend/lib by `npm run contracts:sync` in mobile/. Do not edit here.\n\n';

// Git may check files out with Windows line endings.
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const list = (path) => readdirSync(path).filter((name) => name.endsWith('.ts'));

const wanted = new Map(
  list(join(backend, 'contracts')).map((name) => [name, header + read(join(backend, 'contracts', name))])
);
wanted.set(
  'mobile.ts',
  header + read(join(backend, 'mobile', 'contract.ts')).replace("from '../contracts'", "from './index'")
);

// Pure rules that must not differ between the web app and this one.
const shared = {
  'instagram-fit.ts': ['image', 'instagram-fit.ts'],
  'zoned-time.ts': ['time-zone.ts'],
  'calendar-entries.ts': ['calendar.ts'],
};
for (const [name, path] of Object.entries(shared)) {
  const text = read(join(app, '..', 'frontend', 'lib', ...path))
    .replace(/from '@\/(lib\/contracts|types\/api)'/g, "from './index'")
    .replace("from './time-zone'", "from './zoned-time'");
  if (text.includes("'@/")) throw new Error(`${name} now imports something the app does not have.`);
  wanted.set(name, webHeader + text);
}

mkdirSync(target, { recursive: true });
const present = list(target);
const changed = [...wanted].filter(
  ([name, text]) => !present.includes(name) || read(join(target, name)) !== text
);
const stale = present.filter((name) => !wanted.has(name));

if (process.argv.includes('--check')) {
  if (changed.length || stale.length) {
    const names = [...changed.map(([name]) => name), ...stale].join(', ');
    console.error(`App contracts are out of date: ${names}.\nRun "npm run contracts:sync" in mobile/.`);
    process.exit(1);
  }
  console.log(`App contracts match (${wanted.size} files).`);
} else {
  for (const [name, text] of changed) writeFileSync(join(target, name), text);
  for (const name of stale) rmSync(join(target, name));
  console.log(`Contracts synced: ${changed.length} updated, ${stale.length} removed.`);
}
