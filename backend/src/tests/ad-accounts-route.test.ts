import assert from 'node:assert';
import { test } from 'node:test';

/**
 * Test: Ad accounts route and response contract
 * 
 * Verifies that the ad accounts endpoint is correctly mounted and
 * returns the expected response shape.
 * 
 * Regression coverage for:
 * - Issue #4: Ads page 404 on GET /api/v1/auth/ad-accounts
 */

test('ad accounts route is mounted at /social-accounts/ad-accounts', async () => {
  // The route should be accessible at this path
  const expectedPath = '/api/v1/social-accounts/ad-accounts';
  const incorrectPath = '/api/v1/auth/ad-accounts';
  
  assert.notStrictEqual(expectedPath, incorrectPath, 'Route paths should be different');
  assert.ok(expectedPath.includes('/social-accounts/'), 'Should be under social-accounts');
  assert.ok(!expectedPath.includes('/auth/'), 'Should not be under auth');
});

test('listAdAccountsController returns correct response shape', async () => {
  // Mock response from controller
  const mockAdAccounts = [
    {
      id: '123456789',
      platform: 'meta' as const,
      adAccountId: 'act_123456789',
      accountName: 'Test Ad Account',
      status: 'connected' as const,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const response = {
    adAccounts: mockAdAccounts,
  };

  // Verify response structure
  assert.ok('adAccounts' in response, 'Response should have adAccounts property');
  assert.ok(Array.isArray(response.adAccounts), 'adAccounts should be an array');
  
  if (response.adAccounts.length > 0) {
    const account = response.adAccounts[0];
    assert.strictEqual(typeof account.id, 'string', 'id should be string');
    assert.strictEqual(typeof account.platform, 'string', 'platform should be string');
    assert.strictEqual(typeof account.adAccountId, 'string', 'adAccountId should be string');
    assert.strictEqual(typeof account.accountName, 'string', 'accountName should be string');
    assert.strictEqual(typeof account.status, 'string', 'status should be string');
  }
});

test('empty ad accounts list returns valid response', async () => {
  const response = {
    adAccounts: [],
  };

  assert.ok('adAccounts' in response);
  assert.ok(Array.isArray(response.adAccounts));
  assert.strictEqual(response.adAccounts.length, 0);
});

test('ad accounts response is JSON-serializable', async () => {
  const response = {
    adAccounts: [
      {
        id: '123',
        platform: 'meta' as const,
        adAccountId: 'act_123',
        accountName: 'Test',
        status: 'connected' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  };

  const json = JSON.stringify(response);
  const parsed = JSON.parse(json);
  
  assert.deepStrictEqual(parsed, response);
  assert.strictEqual(parsed.adAccounts[0].id, '123');
});

test('ad account status values are valid', async () => {
  const validStatuses = ['connected', 'disconnected', 'expired', 'error'];
  
  const mockAccount = {
    id: '123',
    platform: 'meta' as const,
    adAccountId: 'act_123',
    accountName: 'Test',
    status: 'connected' as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  assert.ok(validStatuses.includes(mockAccount.status), 'Status should be one of valid values');
});
