import { Page, expect, Route } from '@playwright/test';
import { TIMEOUTS } from './test-data';

/**
 * Wait for page to be fully loaded
 */
export async function waitForPageLoad(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: TIMEOUTS.navigation });
}

/**
 * Wait for API request to complete
 */
export async function waitForApiRequest(page: Page, urlPattern: string | RegExp) {
  return await page.waitForResponse(
    (response) => {
      const url = response.url();
      if (typeof urlPattern === 'string') {
        return url.includes(urlPattern);
      }
      return urlPattern.test(url);
    },
    { timeout: TIMEOUTS.apiRequest }
  );
}

/**
 * Fill form field and wait for validation
 */
export async function fillFormField(page: Page, selector: string, value: string) {
  await page.fill(selector, value);
  await page.locator(selector).blur();
  await page.waitForTimeout(TIMEOUTS.shortWait); // Wait for validation
}

/**
 * Click button and wait for response
 */
export async function clickAndWaitForResponse(
  page: Page,
  buttonSelector: string,
  urlPattern: string | RegExp
) {
  const [response] = await Promise.all([
    waitForApiRequest(page, urlPattern),
    page.click(buttonSelector),
  ]);
  
  return response;
}

/**
 * Navigate to dashboard
 */
export async function navigateToDashboard(page: Page) {
  await page.goto('/dashboard');
  await waitForPageLoad(page);
}

/**
 * Navigate to content page
 */
export async function navigateToContent(page: Page) {
  await page.goto('/dashboard/content');
  await waitForPageLoad(page);
}

/**
 * Navigate to social accounts page
 */
export async function navigateToSocialAccounts(page: Page) {
  await page.goto('/dashboard/accounts');
  await waitForPageLoad(page);
}

/**
 * Check if element is visible
 */
export async function expectVisible(page: Page, selector: string) {
  await expect(page.locator(selector)).toBeVisible({ timeout: TIMEOUTS.mediumWait });
}

/**
 * Check if element contains text
 */
export async function expectText(page: Page, selector: string, text: string | RegExp) {
  await expect(page.locator(selector)).toContainText(text, { timeout: TIMEOUTS.mediumWait });
}

/**
 * Check if page has URL
 */
export async function expectURL(page: Page, url: string | RegExp) {
  await expect(page).toHaveURL(url, { timeout: TIMEOUTS.navigation });
}

/**
 * Check if toast/notification appears
 */
export async function expectToast(page: Page, message: string | RegExp) {
  const toast = page.locator('[role="status"], [data-testid="toast"], .toast');
  await expect(toast).toContainText(message, { timeout: TIMEOUTS.mediumWait });
}

/**
 * Check if error message appears
 */
export async function expectError(page: Page, message: string | RegExp) {
  const error = page.locator('[role="alert"], [data-testid="error"], .error');
  await expect(error).toContainText(message, { timeout: TIMEOUTS.mediumWait });
}

/**
 * Upload file
 */
export async function uploadFile(page: Page, inputSelector: string, filePath: string) {
  await page.setInputFiles(inputSelector, filePath);
  await page.waitForTimeout(TIMEOUTS.shortWait);
}

/**
 * Select dropdown option
 */
export async function selectOption(page: Page, selector: string, value: string) {
  await page.selectOption(selector, value);
  await page.waitForTimeout(TIMEOUTS.shortWait);
}

/**
 * Check checkbox
 */
export async function checkCheckbox(page: Page, selector: string) {
  await page.check(selector);
  await page.waitForTimeout(TIMEOUTS.shortWait);
}

/**
 * Uncheck checkbox
 */
export async function uncheckCheckbox(page: Page, selector: string) {
  await page.uncheck(selector);
  await page.waitForTimeout(TIMEOUTS.shortWait);
}

/**
 * Scroll to element
 */
export async function scrollToElement(page: Page, selector: string) {
  await page.locator(selector).scrollIntoViewIfNeeded();
}

/**
 * Take screenshot
 */
export async function takeScreenshot(page: Page, name: string) {
  await page.screenshot({ path: `e2e/screenshots/${name}.png`, fullPage: true });
}

/**
 * Wait for loading to finish
 */
export async function waitForLoading(page: Page) {
  // Wait for loading spinner to disappear
  await page.waitForSelector('[data-testid="loading"], .loading', { 
    state: 'hidden',
    timeout: TIMEOUTS.longWait 
  }).catch(() => {
    // Loading indicator might not appear, that's okay
  });
}

/**
 * Mock API response
 */
export async function mockApiResponse(
  page: Page,
  urlPattern: string | RegExp,
  response: any,
  status: number = 200
) {
  await page.route(urlPattern, async (route: Route) => {
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(response),
    });
  });
}

/**
 * Intercept and modify API request
 */
export async function interceptApiRequest(
  page: Page,
  urlPattern: string | RegExp,
  modifier: (request: any) => any
) {
  await page.route(urlPattern, async (route: Route) => {
    const request = route.request();
    const modifiedData = modifier(request);
    await route.continue(modifiedData);
  });
}
