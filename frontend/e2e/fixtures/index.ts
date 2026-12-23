import { Page, test as base } from '@playwright/test';
import { setupAuthenticatedUser, AuthState, clearAuthState } from './auth-helpers';
import { generateTestUser } from './test-data';

/**
 * Extended test fixtures with authentication
 */
type AuthenticatedPageFixture = {
  page: Page;
  authState: AuthState;
};

type TestFixtures = {
  authenticatedPage: AuthenticatedPageFixture;
  testUser: ReturnType<typeof generateTestUser>;
  authState: AuthState;
};

/**
 * Extend Playwright test with custom fixtures
 */
export const test = base.extend<TestFixtures>({
  /**
   * Authenticated page fixture
   * Automatically creates a user, logs in, and cleans up after the test
   */
  authenticatedPage: async ({ page }, use) => {
    // Setup: Create and authenticate user
    const { authState } = await setupAuthenticatedUser(page);
    
    // Provide authenticated page to test
    await use({ page, authState });
    
    // Teardown: Clear auth state
    await clearAuthState(page);
  },

  /**
   * Test user data fixture
   */
  testUser: async ({}, use) => {
    const user = generateTestUser();
    await use(user);
  },

  /**
   * Auth state fixture (requires manual setup)
   */
  authState: async ({ page, testUser }, use) => {
    const { authState } = await setupAuthenticatedUser(page);
    await use(authState);
  },
});

export { expect } from '@playwright/test';
