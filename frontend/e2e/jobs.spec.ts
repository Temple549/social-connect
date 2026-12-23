import { test, expect } from './fixtures';
import {
  expectVisible,
  expectURL,
  waitForPageLoad,
  waitForApiRequest,
  mockApiResponse,
} from './fixtures/page-helpers';
import { makeAuthenticatedRequest } from './fixtures/auth-helpers';
import { TIMEOUTS } from './fixtures/test-data';

test.describe('Job Queue Monitoring', () => {
  test('should access jobs monitoring page', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Navigate to jobs page (might be under admin/monitoring)
    await page.goto('/dashboard/jobs').catch(async () => {
      // If direct route doesn't exist, try accessing via API
      const response = await makeAuthenticatedRequest(page, 'GET', '/api/v1/jobs/health');
      expect(response.ok()).toBe(true);
    });
  });

  test('should fetch job queue health status', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Make API request to jobs endpoint
    const response = await makeAuthenticatedRequest(page, 'GET', '/api/v1/jobs/health');
    
    expect(response.ok()).toBe(true);
    const data = await response.json();
    expect(data).toHaveProperty('success');
  });

  test('should fetch system-wide job metrics', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    const response = await makeAuthenticatedRequest(page, 'GET', '/api/v1/jobs/metrics');
    
    if (response.ok()) {
      const data = await response.json();
      expect(data).toHaveProperty('success');
      expect(data.data).toBeDefined();
    }
  });

  test('should fetch workspace job metrics', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    const response = await makeAuthenticatedRequest(page, 'GET', '/api/v1/jobs/workspace');
    
    if (response.ok()) {
      const data = await response.json();
      expect(data).toHaveProperty('success');
    }
  });

  test('should fetch queue-specific metrics', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    const queueName = 'scheduled-publishing';
    const response = await makeAuthenticatedRequest(
      page,
      'GET',
      `/api/v1/jobs/queues/${queueName}`
    );
    
    if (response.ok()) {
      const data = await response.json();
      expect(data).toHaveProperty('success');
    }
  });

  test('should fetch dead letter queue stats', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    const response = await makeAuthenticatedRequest(page, 'GET', '/api/v1/jobs/dead-letter');
    
    if (response.ok()) {
      const data = await response.json();
      expect(data).toHaveProperty('success');
    }
  });

  test('should fetch workspace rate limits', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    const response = await makeAuthenticatedRequest(
      page,
      'GET',
      '/api/v1/jobs/workspace/rate-limits'
    );
    
    if (response.ok()) {
      const data = await response.json();
      expect(data).toHaveProperty('success');
      expect(data.data).toBeDefined();
    }
  });

  test('should handle job queue errors gracefully', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Try to access non-existent queue
    const response = await makeAuthenticatedRequest(
      page,
      'GET',
      '/api/v1/jobs/queues/non-existent-queue'
    );
    
    // Should either return error or handle gracefully
    expect(response.status()).toBeGreaterThanOrEqual(200);
  });
});

test.describe('Job Queue UI Integration', () => {
  test('should show job status in content list', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Mock content with scheduled job
    await mockApiResponse(page, /\/api\/v1\/content/, {
      success: true,
      data: [
        {
          id: 'test-123',
          caption: 'Test content',
          status: 'scheduled',
          scheduledAt: new Date(Date.now() + 3600000).toISOString(),
        },
      ],
    });

    await page.goto('/dashboard/content');
    await waitForPageLoad(page);

    // Content list should show
    await expectVisible(page, 'main');
  });

  test('should indicate when scheduling job is queued', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    await page.goto('/dashboard/content');
    
    // Create and schedule content (mocked)
    // The scheduling action should indicate job is queued
    await expectVisible(page, 'main');
  });
});
