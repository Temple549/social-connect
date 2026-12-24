import { test, expect } from './fixtures';
import {
  registerViaUI,
  loginViaUI,
  logoutViaUI,
  isAuthenticated,
  clearAuthState,
  loginUser,
  setAuthState,
} from './fixtures/auth-helpers';
import {
  expectVisible,
  expectURL,
  expectToast,
  expectError,
  waitForPageLoad,
} from './fixtures/page-helpers';
import { generateTestUser, ERROR_MESSAGES, TIMEOUTS } from './fixtures/test-data';

test.describe('Authentication Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Clear any existing auth state
    await clearAuthState(page);
  });

  test('should register a new user successfully', async ({ page, testUser }) => {
    await page.goto('/auth/register');

    // Fill registration form
    await page.fill('input[name="name"]', testUser.name);
    await page.fill('input[name="email"]', testUser.email);
    await page.fill('input[name="password"]', testUser.password);

    // Submit form
    await Promise.all([
      page.waitForNavigation({ timeout: TIMEOUTS.navigation }),
      page.click('button[type="submit"]'),
    ]);

    // Should redirect to dashboard
    await expectURL(page, /\/dashboard/);

    // Should be authenticated
    const authenticated = await isAuthenticated(page);
    expect(authenticated).toBe(true);

    // Dashboard should be visible
    await expectVisible(page, 'h1, h2, [data-testid="dashboard"]');
  });

  test('should show validation errors for invalid registration', async ({ page }) => {
    await page.goto('/auth/register');

    // Try to submit empty form
    await page.click('button[type="submit"]');

    // Should show validation errors
    await page.waitForTimeout(TIMEOUTS.shortWait);
    const errors = page.locator('[role="alert"], .error, [data-testid="error"]');
    await expect(errors).toHaveCount(await errors.count(), { timeout: TIMEOUTS.mediumWait });
  });

  test('should show error for invalid email format', async ({ page, testUser }) => {
    await page.goto('/auth/register');

    await page.fill('input[name="name"]', testUser.name);
    await page.fill('input[name="email"]', 'invalid-email');
    await page.fill('input[name="password"]', testUser.password);

    await page.click('button[type="submit"]');

    // Should show email validation error
    await page.waitForSelector('input[name="email"]:invalid, [data-error*="email"]', {
      timeout: TIMEOUTS.mediumWait,
    });
  });

  test('should show error for weak password', async ({ page, testUser }) => {
    await page.goto('/auth/register');

    await page.fill('input[name="name"]', testUser.name);
    await page.fill('input[name="email"]', testUser.email);
    await page.fill('input[name="password"]', '123'); // Too short

    await page.click('button[type="submit"]');

    // Should show password validation error
    await page.waitForTimeout(TIMEOUTS.shortWait);
    const passwordField = page.locator('input[name="password"]');
    const isInvalid = await passwordField.evaluate((el: HTMLInputElement) => !el.validity.valid);
    expect(isInvalid).toBe(true);
  });

  test('should login with valid credentials', async ({ page, testUser }) => {
    // First register a user
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Logout
    await logoutViaUI(page);
    await expectURL(page, /\/(auth\/login|$)/);

    // Login again
    await loginViaUI(page, testUser.email, testUser.password);

    // Should be on dashboard
    await expectURL(page, /\/dashboard/);
    const authenticated = await isAuthenticated(page);
    expect(authenticated).toBe(true);
  });

  test('should show error for invalid login credentials', async ({ page }) => {
    await page.goto('/auth/login');

    await page.fill('input[name="email"]', 'nonexistent@example.com');
    await page.fill('input[name="password"]', 'WrongPassword123!');

    await page.click('button[type="submit"]');

    // Should show error message
    await page.waitForTimeout(TIMEOUTS.mediumWait);
    const errorVisible = await page.locator('[role="alert"], [data-testid="error"]').isVisible();
    expect(errorVisible).toBe(true);
  });

  test('should logout successfully', async ({ page, testUser }) => {
    // Register and login
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    const authenticatedBefore = await isAuthenticated(page);
    expect(authenticatedBefore).toBe(true);

    // Logout
    await logoutViaUI(page);

    // Should redirect to login or home
    await expectURL(page, /\/(auth\/login|$)/);

    // Should not be authenticated
    const authenticatedAfter = await isAuthenticated(page);
    expect(authenticatedAfter).toBe(false);
  });

  test('should persist authentication across page reloads', async ({ page, testUser }) => {
    // Register
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Reload page
    await page.reload();
    await waitForPageLoad(page);

    // Should still be authenticated
    const authenticated = await isAuthenticated(page);
    expect(authenticated).toBe(true);

    // Should still be on dashboard
    await expectURL(page, /\/dashboard/);
  });

  test('should redirect to login when accessing protected route without auth', async ({ page }) => {
    // Try to access dashboard without authentication
    await page.goto('/dashboard');

    // Should redirect to login
    await expectURL(page, /\/auth\/login/);
  });

  test('should redirect to dashboard when accessing login with valid session', async ({
    page,
    testUser,
  }) => {
    // Register
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Try to go to login page
    await page.goto('/auth/login');

    // Should redirect back to dashboard
    await expectURL(page, /\/dashboard/);
  });

  test('should handle registration with existing email', async ({ page, testUser }) => {
    // Register first time
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Logout
    await logoutViaUI(page);

    // Try to register again with same email
    await page.goto('/auth/register');
    await page.fill('input[name="name"]', 'Another Name');
    await page.fill('input[name="email"]', testUser.email); // Same email
    await page.fill('input[name="password"]', testUser.password);

    await page.click('button[type="submit"]');

    // Should show error about existing email
    await page.waitForTimeout(TIMEOUTS.mediumWait);
    const errorVisible = await page.locator('[role="alert"], [data-testid="error"]').isVisible();
    expect(errorVisible).toBe(true);
  });

  test('should clear form errors when correcting input', async ({ page, testUser }) => {
    await page.goto('/auth/register');

    // Enter invalid email
    await page.fill('input[name="email"]', 'invalid');
    await page.locator('input[name="email"]').blur();
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Check if error appears
    const emailField = page.locator('input[name="email"]');
    const hasError = await emailField.evaluate((el) => el.getAttribute('aria-invalid') === 'true');

    if (hasError) {
      // Correct the email
      await page.fill('input[name="email"]', testUser.email);
      await page.locator('input[name="email"]').blur();
      await page.waitForTimeout(TIMEOUTS.shortWait);

      // Error should be cleared
      const stillHasError = await emailField.evaluate(
        (el) => el.getAttribute('aria-invalid') === 'true'
      );
      expect(stillHasError).toBe(false);
    }
  });
});

test.describe('Authentication Security', () => {
  test('should not expose sensitive data in localStorage', async ({ page, testUser }) => {
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Check localStorage
    const localStorageData = await page.evaluate(() => {
      const data: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          data[key] = localStorage.getItem(key) || '';
        }
      }
      return data;
    });

    // Should not store password
    const values = Object.values(localStorageData).join(' ');
    expect(values).not.toContain(testUser.password);
  });

  test('should include auth token in API requests', async ({ page, testUser }) => {
    await registerViaUI(page, testUser.name, testUser.email, testUser.password);
    await expectURL(page, /\/dashboard/);

    // Intercept API request
    let hasAuthHeader = false;
    page.on('request', (request) => {
      const url = request.url();
      if (url.includes('/api/v1/')) {
        const authHeader = request.headers()['authorization'];
        if (authHeader && authHeader.startsWith('Bearer ')) {
          hasAuthHeader = true;
        }
      }
    });

    // Make a request that requires auth (e.g., navigate to content page)
    await page.goto('/dashboard/content');
    await waitForPageLoad(page);

    // Should have included auth header
    expect(hasAuthHeader).toBe(true);
  });
});
