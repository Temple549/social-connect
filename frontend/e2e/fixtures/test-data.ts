/**
 * Test data generators for E2E tests
 */

/**
 * Generate unique test user data
 */
export function generateTestUser() {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 10000);
  
  return {
    name: `Test User ${random}`,
    email: `test.user.${timestamp}.${random}@example.com`,
    password: 'TestPassword123!',
  };
}

/**
 * Generate test content data
 */
export function generateTestContent() {
  const timestamp = Date.now();
  
  return {
    caption: `Test content ${timestamp} - This is a test post for E2E testing. #test #playwright`,
    scheduledAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
  };
}

/**
 * Test workspace data
 */
export const TEST_WORKSPACE = {
  name: 'Test Workspace',
};

/**
 * API endpoints
 */
export const API_ENDPOINTS = {
  register: '/api/v1/auth/register',
  login: '/api/v1/auth/login',
  content: '/api/v1/content',
  media: '/api/v1/content/:id/media',
  socialAccounts: '/api/v1/social-accounts',
  jobs: '/api/v1/jobs',
  analytics: '/api/v1/analytics',
};

/**
 * Test file paths for uploads
 */
export const TEST_FILES = {
  image: 'e2e/fixtures/test-image.jpg',
  invalidFile: 'e2e/fixtures/test-document.pdf',
};

/**
 * Common test timeouts
 */
export const TIMEOUTS = {
  navigation: 30000,
  apiRequest: 10000,
  upload: 30000,
  shortWait: 1000,
  mediumWait: 3000,
  longWait: 5000,
};

/**
 * Error messages to test
 */
export const ERROR_MESSAGES = {
  invalidEmail: 'Invalid email format',
  weakPassword: 'Password must be at least 8 characters',
  emailTaken: 'Email already exists',
  unauthorized: 'Unauthorized',
  notFound: 'Not found',
  rateLimited: 'Too many requests',
};

/**
 * Success messages to test
 */
export const SUCCESS_MESSAGES = {
  registered: 'Registration successful',
  loggedIn: 'Login successful',
  contentCreated: 'Content created successfully',
  contentScheduled: 'Content scheduled successfully',
  mediaUploaded: 'Media uploaded successfully',
};
