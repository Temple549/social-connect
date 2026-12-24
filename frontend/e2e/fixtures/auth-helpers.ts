import { Page } from '@playwright/test';
import { generateTestUser, API_ENDPOINTS, TIMEOUTS } from './test-data';

function getBaseUrl(page: Page): string {
  return (page.context() as any)._options.baseURL || process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3003';
}

/**
 * Authentication state storage
 */
export interface AuthState {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  workspace: {
    id: string;
    name: string;
  };
}

/**
 * Register a new test user via API
 */
export async function registerUser(page: Page) {
  const userData = generateTestUser();
  const baseURL = getBaseUrl(page);
  
  const response = await page.request.post(`${baseURL}${API_ENDPOINTS.register}`, {
    data: userData,
    timeout: TIMEOUTS.apiRequest,
  });

  if (!response.ok()) {
    throw new Error(`Registration failed: ${response.status()} ${await response.text()}`);
  }

  const data = await response.json();
  
  return {
    userData,
    authState: data.data as AuthState,
  };
}

/**
 * Login user via API
 */
export async function loginUser(page: Page, email: string, password: string): Promise<AuthState> {
  const baseURL = getBaseUrl(page);
  const response = await page.request.post(`${baseURL}${API_ENDPOINTS.login}`, {
    data: { email, password },
    timeout: TIMEOUTS.apiRequest,
  });

  if (!response.ok()) {
    throw new Error(`Login failed: ${response.status()} ${await response.text()}`);
  }

  const data = await response.json();
  return data.data as AuthState;
}

/**
 * Set authentication state in browser
 */
export async function setAuthState(page: Page, authState: AuthState) {
  // Store auth token in localStorage
  await page.evaluate((token) => {
    localStorage.setItem('auth-token', token);
  }, authState.token);
  
  // Also set as cookie for API requests
  await page.context().addCookies([{
    name: 'auth-token',
    value: authState.token,
    domain: 'localhost',
    path: '/',
    httpOnly: false,
    secure: false,
    sameSite: 'Lax',
  }]);
}

/**
 * Clear authentication state
 */
export async function clearAuthState(page: Page) {
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  
  await page.context().clearCookies();
}

/**
 * Check if user is authenticated
 */
export async function isAuthenticated(page: Page): Promise<boolean> {
  const token = await page.evaluate(() => localStorage.getItem('auth-token'));
  return !!token;
}

/**
 * Register and login a test user (full flow)
 */
export async function setupAuthenticatedUser(page: Page) {
  const { userData, authState } = await registerUser(page);
  await setAuthState(page, authState);
  
  return {
    user: userData,
    authState,
  };
}

/**
 * Navigate to login page and submit credentials
 */
export async function loginViaUI(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  
  await Promise.all([
    page.waitForNavigation({ timeout: TIMEOUTS.navigation }),
    page.click('button[type="submit"]'),
  ]);
}

/**
 * Navigate to register page and submit form
 */
export async function registerViaUI(page: Page, name: string, email: string, password: string) {
  await page.goto('/auth/register');
  
  await page.fill('input[name="name"]', name);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  
  await Promise.all([
    page.waitForNavigation({ timeout: TIMEOUTS.navigation }),
    page.click('button[type="submit"]'),
  ]);
}

/**
 * Logout via UI
 */
export async function logoutViaUI(page: Page) {
  // Click user menu or logout button
  await page.click('[data-testid="user-menu"], button:has-text("Logout"), a:has-text("Logout")');
  
  // Wait for redirect to login or home page
  await page.waitForURL(/\/(auth\/login|$)/, { timeout: TIMEOUTS.navigation });
}

/**
 * Get auth token from localStorage
 */
export async function getAuthToken(page: Page): Promise<string | null> {
  return await page.evaluate(() => localStorage.getItem('auth-token'));
}

/**
 * Make authenticated API request
 */
export async function makeAuthenticatedRequest(
  page: Page,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
  endpoint: string,
  data?: any
) {
  const token = await getAuthToken(page);
  const baseURL = getBaseUrl(page);
  
  if (!token) {
    throw new Error('No auth token found');
  }

  const response = await page.request.fetch(`${baseURL}${endpoint}`, {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    data,
    timeout: TIMEOUTS.apiRequest,
  });

  return response;
}
