import { AuthResult } from '@/types/api';

const TOKEN_KEY = 'social_connect_token';
const USER_KEY = 'social_connect_user';
const WORKSPACE_KEY = 'social_connect_workspace';

export function saveSession(authResult: AuthResult): void {
  if (typeof window === 'undefined') return;
  
  localStorage.setItem(TOKEN_KEY, authResult.accessToken);
  localStorage.setItem(USER_KEY, JSON.stringify(authResult.user));
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(authResult.workspace));
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser() {
  if (typeof window === 'undefined') return null;
  const userData = localStorage.getItem(USER_KEY);
  return userData ? JSON.parse(userData) : null;
}

export function getWorkspace() {
  if (typeof window === 'undefined') return null;
  const workspaceData = localStorage.getItem(WORKSPACE_KEY);
  return workspaceData ? JSON.parse(workspaceData) : null;
}

/** Keep the stored copy up to date after a change. */
export function saveWorkspace(workspace: AuthResult['workspace']): void {
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(WORKSPACE_KEY);
}

export function isAuthenticated(): boolean {
  return !!getToken();
}
