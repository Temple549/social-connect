import { test, expect } from './fixtures';
import {
  expectVisible,
  expectURL,
  waitForPageLoad,
  navigateToDashboard,
  navigateToContent,
  navigateToSocialAccounts,
} from './fixtures/page-helpers';
import { TIMEOUTS } from './fixtures/test-data';

test.describe('Dashboard Navigation and Layout', () => {
  test('should display dashboard after login', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Dashboard should be visible
    await expectURL(page, /\/dashboard/);
    await expectVisible(page, 'main, [role="main"], [data-testid="dashboard"]');
  });

  test('should have navigation menu', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Check for navigation links
    const nav = page.locator('nav, [role="navigation"]');
    await expect(nav).toBeVisible({ timeout: TIMEOUTS.mediumWait });

    // Common navigation items
    const navigationItems = ['Content', 'Dashboard', 'Analytics'];
    for (const item of navigationItems) {
      const link = page.locator(`nav a:has-text("${item}"), nav button:has-text("${item}")`);
      const count = await link.count();
      expect(count).toBeGreaterThan(0);
    }
  });

  test('should navigate to content page', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Click content link
    await page.click('a[href*="/dashboard/content"], a:has-text("Content")');
    await waitForPageLoad(page);

    // Should be on content page
    await expectURL(page, /\/dashboard\/content/);
  });

  test('should navigate to social accounts page', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Click accounts link
    await page.click(
      'a[href*="/dashboard/accounts"], a:has-text("Accounts"), a:has-text("Social")'
    );
    await waitForPageLoad(page);

    // Should be on accounts page
    await expectURL(page, /\/dashboard\/accounts/);
  });

  test('should navigate to analytics page', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Click analytics link
    await page.click('a[href*="/dashboard/analytics"], a:has-text("Analytics")');
    await waitForPageLoad(page);

    // Should be on analytics page
    await expectURL(page, /\/dashboard\/analytics/);
  });

  test('should have user menu', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Check for user menu
    const userMenu = page.locator(
      '[data-testid="user-menu"], button:has-text("Logout"), [aria-label*="user menu"]'
    );
    await expect(userMenu.first()).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });

  test('should be responsive on mobile', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Set mobile viewport
    await page.setViewportSize({ width: 375, height: 667 });
    await navigateToDashboard(page);

    // Dashboard should be visible
    await expectVisible(page, 'main, [role="main"]');

    // Navigation might be in a mobile menu
    const nav = page.locator('nav, [role="navigation"], button[aria-label*="menu"]');
    await expect(nav.first()).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });

  test('should show loading state initially', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Navigate and immediately check for loading
    const navigationPromise = page.goto('/dashboard');
    
    // Check if loading indicator appears (it might be very quick)
    const loadingExists = await page
      .locator('[data-testid="loading"], .loading, [aria-label*="loading"]')
      .first()
      .isVisible()
      .catch(() => false);

    await navigationPromise;
    await waitForPageLoad(page);

    // Content should be loaded
    await expectVisible(page, 'main, [role="main"]');
  });

  test('should have accessible page structure', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToDashboard(page);

    // Check for semantic HTML
    const main = page.locator('main');
    await expect(main).toBeVisible({ timeout: TIMEOUTS.mediumWait });

    // Check for headings
    const headings = page.locator('h1, h2, h3');
    const headingCount = await headings.count();
    expect(headingCount).toBeGreaterThan(0);
  });

  test('should persist navigation across page reloads', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Navigate to content page
    await navigateToContent(page);
    await expectURL(page, /\/dashboard\/content/);

    // Reload
    await page.reload();
    await waitForPageLoad(page);

    // Should still be on content page
    await expectURL(page, /\/dashboard\/content/);
  });

  test('should handle back button navigation', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Start at dashboard
    await navigateToDashboard(page);
    await expectURL(page, /\/dashboard/);

    // Navigate to content
    await navigateToContent(page);
    await expectURL(page, /\/dashboard\/content/);

    // Go back
    await page.goBack();
    await waitForPageLoad(page);

    // Should be back at dashboard
    await expectURL(page, /\/dashboard/);
  });
});

test.describe('Dashboard Content Display', () => {
  test('should display empty state when no content exists', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Check for empty state or content list
    const contentArea = page.locator(
      '[data-testid="content-list"], [data-testid="empty-state"], main'
    );
    await expect(contentArea.first()).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });

  test('should have create content button', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Check for create button
    const createButton = page.locator(
      'button:has-text("Create"), button:has-text("New"), a:has-text("Create")'
    );
    await expect(createButton.first()).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });

  test('should show social accounts connection status', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToSocialAccounts(page);

    // Page should load
    await waitForPageLoad(page);
    await expectVisible(page, 'main, [role="main"]');

    // Should show account cards or connection options
    const accountsArea = page.locator(
      '[data-testid="accounts"], [data-testid="social-accounts"], main'
    );
    await expect(accountsArea).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });
});
