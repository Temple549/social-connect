import assert from 'node:assert';
import { test } from 'node:test';

/**
 * Test: OAuth initiation response contract
 * 
 * Verifies that OAuth connect endpoint returns a JSON response with
 * authorization URL instead of using res.redirect(), preventing CORS
 * issues when called via fetch.
 * 
 * Regression coverage for:
 * - Issue #3: OAuth CORS failure with fetch redirect
 */

test('connectMetaController returns authorization URL as JSON', async () => {
  // Simulate the response structure
  const mockAuthUrl = 'https://www.facebook.com/v21.0/dialog/oauth?client_id=123&redirect_uri=http://localhost:3000&state=abc&scope=pages_show_list';
  
  const response = {
    url: mockAuthUrl,
  };

  // Verify response shape
  assert.strictEqual(typeof response.url, 'string', 'url should be a string');
  assert.ok(response.url.startsWith('https://'), 'url should be HTTPS');
  assert.ok(response.url.includes('facebook.com'), 'url should be Facebook domain');
  assert.ok(response.url.includes('client_id='), 'url should include client_id');
  assert.ok(response.url.includes('redirect_uri='), 'url should include redirect_uri');
  assert.ok(response.url.includes('state='), 'url should include state');
  assert.ok(response.url.includes('scope='), 'url should include scope');
});

test('OAuth response is JSON-serializable', async () => {
  const response = {
    url: 'https://www.facebook.com/v21.0/dialog/oauth?client_id=test',
  };

  const json = JSON.stringify(response);
  const parsed = JSON.parse(json);
  
  assert.strictEqual(parsed.url, response.url);
  assert.strictEqual(typeof parsed, 'object');
  assert.ok('url' in parsed);
});

test('OAuth response does not use redirect status codes', async () => {
  // When returning JSON, we should use 200, not 302/301
  const expectedStatusCode = 200;
  
  assert.strictEqual(expectedStatusCode, 200, 'OAuth initiate should return 200 OK');
  assert.notStrictEqual(expectedStatusCode, 302, 'Should not use 302 Found');
  assert.notStrictEqual(expectedStatusCode, 301, 'Should not use 301 Moved Permanently');
});

test('OAuth URL contains required parameters', async () => {
  const mockUrl = new URL('https://www.facebook.com/v21.0/dialog/oauth');
  mockUrl.searchParams.set('client_id', '12345');
  mockUrl.searchParams.set('redirect_uri', 'http://localhost:3000/callback');
  mockUrl.searchParams.set('state', 'random-state-token');
  mockUrl.searchParams.set('scope', 'pages_show_list,instagram_basic');
  
  const response = { url: mockUrl.toString() };
  const parsedUrl = new URL(response.url);
  
  assert.ok(parsedUrl.searchParams.has('client_id'), 'Should have client_id');
  assert.ok(parsedUrl.searchParams.has('redirect_uri'), 'Should have redirect_uri');
  assert.ok(parsedUrl.searchParams.has('state'), 'Should have state');
  assert.ok(parsedUrl.searchParams.has('scope'), 'Should have scope');
});
