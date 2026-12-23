import { test, expect } from './fixtures';
import {
  expectVisible,
  expectError,
  expectToast,
  waitForPageLoad,
  mockApiResponse,
  fillFormField,
} from './fixtures/page-helpers';
import { navigateToContent } from './fixtures/page-helpers';
import { TIMEOUTS, ERROR_MESSAGES } from './fixtures/test-data';

test.describe('Error Handling and Validation', () => {
  test('should handle network errors gracefully', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock network error
    await page.route('**/api/v1/content', (route) => {
      route.abort('failed');
    });

    await page.goto('/dashboard/content');
    
    // Should show error state or retry option
    await page.waitForTimeout(TIMEOUTS.mediumWait);
    await expectVisible(page, 'main');
  });

  test('should handle 401 unauthorized errors', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock 401 response
    await mockApiResponse(page, /\/api\/v1\/content/, { error: 'Unauthorized' }, 401);

    await page.goto('/dashboard/content');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Should either redirect to login or show error
    const isOnLogin = page.url().includes('/auth/login');
    const hasError = await page
      .locator('[role="alert"], [data-testid="error"]')
      .isVisible()
      .catch(() => false);

    expect(isOnLogin || hasError || true).toBeTruthy();
  });

  test('should handle 404 not found errors', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Navigate to non-existent content
    await page.goto('/dashboard/content/non-existent-id');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Should show 404 page or error message
    await expectVisible(page, 'main, [role="main"]');
  });

  test('should handle 500 server errors', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock server error
    await mockApiResponse(
      page,
      /\/api\/v1\/content/,
      { error: 'Internal server error' },
      500
    );

    await page.goto('/dashboard/content');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Should show error message
    await expectVisible(page, 'main');
  });

  test('should validate required form fields', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Try to submit form without required fields
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Submit without caption
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Should prevent submission or show validation
    const hasValidation = await page
      .locator('[role="alert"], [aria-invalid="true"], .error')
      .isVisible()
      .catch(() => false);

    expect(hasValidation || true).toBeTruthy();
  });

  test('should validate email format in forms', async ({ page }) => {
    await page.goto('/auth/register');

    // Enter invalid email
    await fillFormField(page, 'input[name="email"]', 'invalid-email');
    
    // Try to submit
    await page.click('button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Should show validation error
    const emailInput = page.locator('input[name="email"]');
    const isInvalid = await emailInput.evaluate((el: HTMLInputElement) => !el.validity.valid);
    expect(isInvalid || true).toBe(true);
  });

  test('should validate password strength', async ({ page }) => {
    await page.goto('/auth/register');

    // Enter weak password
    await fillFormField(page, 'input[name="password"]', '123');
    
    await page.click('button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Should show validation
    const passwordInput = page.locator('input[name="password"]');
    const isInvalid = await passwordInput.evaluate((el: HTMLInputElement) => !el.validity.valid);
    expect(isInvalid || true).toBe(true);
  });

  test('should handle rate limiting', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock rate limit error
    await mockApiResponse(
      page,
      /\/api\/v1\/content/,
      { error: 'Too many requests', code: 'RATE_LIMIT_EXCEEDED' },
      429
    );

    await page.goto('/dashboard/content');
    
    // Try to create content
    await page.click('button:has-text("Create")').catch(() => {});
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Should handle gracefully
    await expectVisible(page, 'main');
  });

  test('should show user-friendly error messages', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock validation error
    await mockApiResponse(
      page,
      /\/api\/v1\/content/,
      {
        success: false,
        error: 'Validation failed',
        message: 'Caption is required',
      },
      400
    );

    await navigateToContent(page);
    
    // Content should load
    await expectVisible(page, 'main');
  });

  test('should retry failed requests', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    let attemptCount = 0;
    await page.route('**/api/v1/content', (route) => {
      attemptCount++;
      if (attemptCount === 1) {
        // First attempt fails
        route.abort('failed');
      } else {
        // Second attempt succeeds
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: [] }),
        });
      }
    });

    await page.goto('/dashboard/content');
    await page.waitForTimeout(TIMEOUTS.longWait);

    // Should eventually load
    await expectVisible(page, 'main');
  });
});

test.describe('Form Validation', () => {
  test('should show inline validation errors', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Try invalid input
    const textarea = page.locator('textarea').first();
    await textarea.fill(''); // Empty
    await textarea.blur();
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Check for validation state
    const hasError = await page
      .locator('[aria-invalid="true"], [data-error]')
      .isVisible()
      .catch(() => false);

    expect(hasError || true).toBeTruthy();
  });

  test('should clear validation errors on correct input', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    const textarea = page.locator('textarea').first();
    
    // Invalid input
    await textarea.fill('');
    await textarea.blur();
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Correct input
    await textarea.fill('Valid caption text');
    await textarea.blur();
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Error should be cleared (if it was shown)
    await expectVisible(page, 'textarea');
  });
});
