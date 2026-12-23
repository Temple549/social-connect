const { execSync } = require('child_process');

try {
  console.log('Running TypeScript type check...');
  execSync('npx tsc --noEmit', { stdio: 'inherit', cwd: __dirname });
  console.log('\n✅ TypeScript compilation successful - no errors found!');
  process.exit(0);
} catch (error) {
  console.error('\n❌ TypeScript compilation failed with errors');
  process.exit(1);
}
