// Verify OAuth URL no longer contains ads_read
const { META_OAUTH_PERMISSIONS } = require('./dist/controllers/meta-connect.controller');
const { buildMetaAuthorizationUrl } = require('./dist/services/meta.service');

console.log('=== OAuth Scope Verification ===\n');
console.log('Current permissions:', META_OAUTH_PERMISSIONS);
console.log('\nChecking for ads_read...');

if (META_OAUTH_PERMISSIONS.includes('ads_read')) {
  console.error('❌ FAIL: ads_read is still in permissions array');
  process.exit(1);
} else {
  console.log('✅ PASS: ads_read successfully removed from permissions array');
}

// Generate a sample OAuth URL
const testState = 'test-state-123';
const authUrl = buildMetaAuthorizationUrl(testState, [...META_OAUTH_PERMISSIONS]);

console.log('\n=== Generated OAuth URL ===');
console.log(authUrl);

const url = new URL(authUrl);
const scope = url.searchParams.get('scope');

console.log('\n=== Scope Analysis ===');
console.log('Scope parameter:', scope);
console.log('Scopes:', scope.split(','));

if (scope.includes('ads_read')) {
  console.error('\n❌ FAIL: ads_read found in generated OAuth URL');
  process.exit(1);
} else {
  console.log('\n✅ PASS: ads_read not present in OAuth URL');
}

console.log('\n=== Required Permissions Present ===');
const requiredPermissions = [
  'pages_show_list',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_comments'
];

let allPresent = true;
requiredPermissions.forEach(perm => {
  const present = scope.includes(perm);
  console.log(`${present ? '✅' : '❌'} ${perm}`);
  if (!present) allPresent = false;
});

if (allPresent) {
  console.log('\n✅ ALL CHECKS PASSED: OAuth request is correct');
  process.exit(0);
} else {
  console.error('\n❌ FAIL: Some required permissions are missing');
  process.exit(1);
}
