# End-to-End Testing Guide

## Overview

Social Connect uses **Playwright** for comprehensive end-to-end testing across multiple browsers and devices. The test suite covers critical user flows including authentication, content management, social account connections, job queue monitoring, and error handling.

## Test Statistics

- **Total Test Files:** 6
- **Total Tests:** 75+
- **Test Coverage:**
  - Authentication: 14 tests
  - Dashboard & Navigation: 16 tests
  - Content Management: 11 tests
  - Social Accounts: 11 tests
  - Job Queue Monitoring: 10 tests
  - Error Handling: 13 tests

## Prerequisites

### Required Services

1. **Backend API** running on `http://localhost:5000`
2. **Frontend** running on `http://localhost:3003`
3. **MongoDB** accessible (for creating test users)
4. **Redis** accessible (for job queue tests)

### Installation

```bash
cd frontend
npm install
npx playwright install --with-deps
```

This installs Playwright and required browser binaries (Chromium, Firefox, WebKit).

## Running Tests

### All Tests

```bash
npm run test:e2e
```

Runs all tests across all configured browsers (Chromium, Firefox, WebKit, Mobile Chrome, Mobile Safari).

### Specific Browser

```bash
# Chromium only
npx playwright test --project=chromium

# Firefox only
npx playwright test --project=firefox

# WebKit (Safari) only
npx playwright test --project=webkit

# Mobile Chrome
npx playwright test --project="Mobile Chrome"
```

### Specific Test File

```bash
npx playwright test e2e/auth.spec.ts
npx playwright test e2e/content.spec.ts
npx playwright test e2e/dashboard.spec.ts
```

### Debug Mode

```bash
npm run test:e2e:debug
```

Opens Playwright Inspector for step-by-step debugging.

### UI Mode

```bash
npm run test:e2e:ui
```

Opens interactive Playwright UI for running and debugging tests.

### Watch Mode

```bash
npx playwright test --watch
```

Re-runs tests when files change (development mode).

## Test Structure

### Test Files

```
frontend/e2e/
├── auth.spec.ts              # Authentication flow tests
├── dashboard.spec.ts         # Navigation and layout tests
├── content.spec.ts           # Content CRUD and scheduling
├── social-accounts.spec.ts   # Social account connections
├── jobs.spec.ts              # Job queue monitoring
├── error-handling.spec.ts    # Error states and validation
└── fixtures/
    ├── auth-helpers.ts       # Authentication utilities
    ├── page-helpers.ts       # Page interaction utilities
    ├── test-data.ts          # Test data generators
    └── index.ts              # Custom fixtures
```

### Test Categories

#### 1. Authentication (`auth.spec.ts`)

- User registration
- Email/password validation
- Login/logout flows
- Session persistence
- Protected route access
- OAuth security

#### 2. Dashboard Navigation (`dashboard.spec.ts`)

- Navigation menu
- Page routing
- Responsive design
- Loading states
- Accessibility
- Browser history

#### 3. Content Management (`content.spec.ts`)

- Create/edit/delete content
- Caption validation
- Content list display
- Status filtering
- Scheduling UI
- Form validation

#### 4. Social Accounts (`social-accounts.spec.ts`)

- Platform display (Facebook/Instagram)
- Connection status
- OAuth flow (mocked)
- Disconnect functionality
- Account selection

#### 5. Job Queue Monitoring (`jobs.spec.ts`)

- Health check API
- System metrics
- Workspace metrics
- Queue-specific metrics
- Dead letter queue
- Rate limiting status

#### 6. Error Handling (`error-handling.spec.ts`)

- Network errors
- HTTP status codes (401, 404, 429, 500)
- Form validation
- Email/password validation
- User-friendly messages
- Retry logic

## Test Fixtures

### Authenticated Page

Automatically creates a user and authenticates:

```typescript
test('should access dashboard', async ({ authenticatedPage }) => {
  const { page, authState } = authenticatedPage;
  await page.goto('/dashboard');
  // User is already authenticated
});
```

### Test User

Generates unique test user data:

```typescript
test('should register', async ({ testUser }) => {
  // testUser.name, testUser.email, testUser.password
});
```

## Helper Functions

### Authentication Helpers

```typescript
import { registerUser, loginUser, setAuthState, clearAuthState } from './fixtures/auth-helpers';

// Register via API
const { userData, authState } = await registerUser(page);

// Login via API
const authState = await loginUser(page, email, password);

// Login via UI
await loginViaUI(page, email, password);

// Logout via UI
await logoutViaUI(page);
```

### Page Helpers

```typescript
import { 
  expectVisible, 
  expectURL, 
  expectToast,
  waitForPageLoad,
  mockApiResponse 
} from './fixtures/page-helpers';

// Check visibility
await expectVisible(page, 'button:has-text("Create")');

// Check URL
await expectURL(page, /\/dashboard/);

// Mock API response
await mockApiResponse(page, /\/api\/v1\/content/, { data: [] });

// Wait for page load
await waitForPageLoad(page);
```

## Configuration

### Playwright Config (`playwright.config.ts`)

```typescript
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  
  use: {
    baseURL: 'http://localhost:3003',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } },
    { name: 'Mobile Safari', use: { ...devices['iPhone 12'] } },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3003',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
```

## CI/CD Integration

### GitHub Actions

Tests run automatically on:
- Push to `main` or `develop` branches
- Pull requests to `main` or `develop`

Workflow file: `.github/workflows/e2e-tests.yml`

Services included:
- MongoDB (test database)
- Redis (job queue)

Artifacts:
- HTML test reports (30 days)
- Videos of failed tests (7 days)

### Running Tests in CI

```bash
# Set CI environment variable
export CI=true

# Run tests
cd frontend
npm run test:e2e
```

## Test Reports

### HTML Report

After running tests, view the report:

```bash
npm run test:e2e:report
```

Opens an interactive HTML report with:
- Test results by browser
- Screenshots of failures
- Video recordings
- Trace viewer for debugging

### Console Report

During test execution, see real-time results:

```
Running 75 tests using 5 workers
  ✓ auth.spec.ts:12:5 › should register successfully (3.2s)
  ✓ auth.spec.ts:25:5 › should login with valid credentials (2.8s)
  ✗ content.spec.ts:45:5 › should create draft content (timeout: 30000ms)
```

## Debugging Tests

### Inspector

```bash
npm run test:e2e:debug
```

- Step through tests line by line
- Inspect page state
- View console logs
- Modify selectors

### Trace Viewer

```bash
npx playwright show-trace trace.zip
```

- Timeline of all actions
- Network requests
- DOM snapshots
- Console logs

### Screenshots

Failed tests automatically capture screenshots in `test-results/`.

### Videos

Failed tests record video in `test-results/`.

## Best Practices

### 1. Use Semantic Selectors

```typescript
// Good - semantic
await page.click('button:has-text("Create")');
await page.locator('[data-testid="submit-button"]').click();

// Avoid - fragile
await page.click('.btn-primary');
```

### 2. Wait for Elements

```typescript
// Good - explicit waits
await expectVisible(page, 'h1:has-text("Dashboard")');

// Avoid - implicit waits
await page.waitForTimeout(5000);
```

### 3. Independent Tests

Each test should be independent:

```typescript
test.beforeEach(async ({ page }) => {
  await clearAuthState(page);
});
```

### 4. Use Fixtures

```typescript
// Good - use fixtures
test('should access dashboard', async ({ authenticatedPage }) => {
  const { page } = authenticatedPage;
});

// Avoid - manual setup in every test
test('should access dashboard', async ({ page }) => {
  await registerUser(page);
  await loginUser(page);
});
```

### 5. Mock External APIs

```typescript
// Mock Meta OAuth
await mockApiResponse(page, /meta\.com/, { success: true });
```

## Troubleshooting

### Tests Timeout

- **Increase timeout:** `test.setTimeout(60000);`
- **Check services:** Ensure backend, MongoDB, Redis are running
- **Check logs:** View backend console for errors

### Element Not Found

- **Inspect page:** Use `await page.pause()` to debug
- **Check selector:** Use Playwright Inspector
- **Wait for element:** Use `expectVisible()` helper

### Authentication Fails

- **Check backend:** Ensure `/api/v1/auth/register` works
- **Check MongoDB:** Verify database connection
- **Clear state:** `await clearAuthState(page)`

### CI Tests Fail Locally Pass

- **Environment:** Set `CI=true` locally
- **Parallel execution:** Run with `--workers=1`
- **Timing issues:** Add explicit waits

## Adding New Tests

### 1. Create Test File

```typescript
// frontend/e2e/new-feature.spec.ts
import { test, expect } from './fixtures';

test.describe('New Feature', () => {
  test('should work correctly', async ({ authenticatedPage }) => {
    const { page } = authenticatedPage;
    
    // Your test code
  });
});
```

### 2. Add Helper Functions

```typescript
// frontend/e2e/fixtures/feature-helpers.ts
export async function performFeatureAction(page: Page) {
  // Helper implementation
}
```

### 3. Run New Test

```bash
npx playwright test e2e/new-feature.spec.ts
```

### 4. Update Documentation

Add your test file to this guide.

## Performance Tips

### Parallel Execution

```bash
# Use all CPU cores
npx playwright test --workers=100%

# Specific number of workers
npx playwright test --workers=4
```

### Reuse Authentication

Use `authenticatedPage` fixture instead of logging in every test.

### Selective Testing

```bash
# Only run failed tests
npx playwright test --last-failed

# Run specific grep pattern
npx playwright test -g "should create"
```

## Resources

- [Playwright Documentation](https://playwright.dev/docs/intro)
- [Playwright Best Practices](https://playwright.dev/docs/best-practices)
- [Playwright API Reference](https://playwright.dev/docs/api/class-playwright)
- [Test Fixtures Guide](https://playwright.dev/docs/test-fixtures)

---

**Last Updated:** 2026-10-02  
**Playwright Version:** 1.48.0  
**Maintained by:** Social Connect Engineering Team
