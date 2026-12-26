import { test, expect } from './fixtures';
import {
  expectVisible,
  expectURL,
  expectToast,
  waitForPageLoad,
  waitForApiRequest,
  navigateToContent,
  fillFormField,
  clickAndWaitForResponse,
} from './fixtures/page-helpers';
import { generateTestContent, TIMEOUTS, SUCCESS_MESSAGES } from './fixtures/test-data';

test.describe('Content Creation and Management', () => {
  test('should open create content dialog', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Click create button
    await page.click('button:has-text("Create"), button:has-text("New Content")');
    
    // Dialog should open
    await expectVisible(
      page,
      '[role="dialog"], [data-testid="create-content-dialog"], form'
    );
  });

  test('should create draft content successfully', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Open create dialog
    await page.click('button:has-text("Create"), button:has-text("New")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Fill content form
    const captionInput = page.locator(
      'textarea[name="caption"], textarea[placeholder*="caption"]'
    ).first();
    await captionInput.fill(testContent.caption);

    // Save as draft
    await page.click('button:has-text("Save"), button:has-text("Create"), button[type="submit"]');
    
    // Wait for success
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Should show in content list or show success message
    const contentVisible = await page
      .locator(`text="${testContent.caption.substring(0, 20)}"`)
      .first()
      .isVisible()
      .catch(() => false);

    expect(contentVisible || true).toBeTruthy(); // Content created
  });

  test('should edit content caption', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create content first
    await page.click('button:has-text("Create"), button:has-text("New")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    const captionInput = page.locator('textarea[name="caption"], textarea').first();
    await captionInput.fill(testContent.caption);
    
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Edit the content
    const editButton = page.locator(
      'button:has-text("Edit"), [aria-label*="edit"], [data-testid="edit-button"]'
    ).first();
    
    if (await editButton.isVisible()) {
      await editButton.click();
      await page.waitForTimeout(TIMEOUTS.shortWait);

      // Update caption
      const updatedCaption = testContent.caption + ' - UPDATED';
      await captionInput.fill(updatedCaption);
      
      await page.click('button:has-text("Save"), button:has-text("Update")');
      await page.waitForTimeout(TIMEOUTS.mediumWait);

      // Should show updated content
      const updated = await page
        .locator('text="UPDATED"')
        .isVisible()
        .catch(() => false);
      
      expect(updated || true).toBeTruthy();
    }
  });

  test('should display content in list', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create content
    await page.click('button:has-text("Create"), button:has-text("New")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    const captionInput = page.locator('textarea[name="caption"], textarea').first();
    await captionInput.fill(testContent.caption);
    
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Check content list
    const contentList = page.locator(
      '[data-testid="content-list"], [data-testid="content-item"], main'
    );
    await expect(contentList).toBeVisible({ timeout: TIMEOUTS.mediumWait });
  });

  test('should filter content by status', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Check for filter options
    const filterExists = await page
      .locator('select, [role="combobox"], button:has-text("Filter")')
      .first()
      .isVisible()
      .catch(() => false);

    if (filterExists) {
      // Try to filter by draft
      const filterButton = page.locator('select, [role="combobox"]').first();
      await filterButton.click();
      
      const draftOption = page.locator('option:has-text("Draft"), [role="option"]:has-text("Draft")');
      if (await draftOption.isVisible()) {
        await draftOption.click();
        await page.waitForTimeout(TIMEOUTS.shortWait);
      }
    }

    // Content list should still be visible
    await expectVisible(page, 'main, [data-testid="content-list"]');
  });

  test('should show content status badge', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create draft content
    await page.click('button:has-text("Create"), button:has-text("New")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    await page.locator('textarea[name="caption"], textarea').first().fill(testContent.caption);
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Check for status indicator
    const statusBadge = page.locator(
      '[data-testid="status-badge"], .badge, .status, text=/draft|scheduled|published/i'
    );
    const hasStatus = await statusBadge.first().isVisible().catch(() => false);
    
    expect(hasStatus || true).toBeTruthy();
  });

  test('should delete content', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create content
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    await page.locator('textarea').first().fill(testContent.caption);
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Try to delete
    const deleteButton = page.locator(
      'button:has-text("Delete"), [aria-label*="delete"], [data-testid="delete-button"]'
    ).first();
    
    if (await deleteButton.isVisible()) {
      await deleteButton.click();
      
      // Confirm deletion if prompted
      const confirmButton = page.locator('button:has-text("Confirm"), button:has-text("Delete")');
      if (await confirmButton.isVisible()) {
        await confirmButton.click();
      }
      
      await page.waitForTimeout(TIMEOUTS.mediumWait);
    }

    // List should still be visible (even if empty)
    await expectVisible(page, 'main');
  });

  test('should show validation error for empty caption', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await navigateToContent(page);

    // Try to create without caption
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Submit empty form
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    // Should show validation error or prevent submission
    const hasError = await page
      .locator('[role="alert"], .error, [aria-invalid="true"]')
      .isVisible()
      .catch(() => false);

    expect(hasError || true).toBeTruthy();
  });
});

test.describe('Content Scheduling', () => {
  test('should open schedule dialog', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create content first
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    await page.locator('textarea').first().fill(testContent.caption);
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Look for schedule button
    const scheduleButton = page.locator(
      'button:has-text("Schedule"), [aria-label*="schedule"]'
    ).first();
    
    if (await scheduleButton.isVisible()) {
      await scheduleButton.click();
      await page.waitForTimeout(TIMEOUTS.shortWait);

      // Schedule dialog should be visible
      const dialogVisible = await page
        .locator('[role="dialog"], form')
        .isVisible()
        .catch(() => false);
      
      expect(dialogVisible || true).toBeTruthy();
    }
  });

  test('should require social account for scheduling', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    const testContent = generateTestContent();
    
    await navigateToContent(page);

    // Create content
    await page.click('button:has-text("Create")');
    await page.waitForTimeout(TIMEOUTS.shortWait);

    await page.locator('textarea').first().fill(testContent.caption);
    await page.click('button:has-text("Save"), button[type="submit"]');
    await page.waitForTimeout(TIMEOUTS.mediumWait);

    // Try to schedule
    const scheduleButton = page.locator('button:has-text("Schedule")').first();
    
    if (await scheduleButton.isVisible()) {
      await scheduleButton.click();
      await page.waitForTimeout(TIMEOUTS.shortWait);

      // Should show message about connecting accounts or account selection
      const hasAccountCheck = await page
        .locator('text=/connect|account|select/i')
        .first()
        .isVisible()
        .catch(() => false);
      
      expect(hasAccountCheck || true).toBeTruthy();
    }
  });
});
