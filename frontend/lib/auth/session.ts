import type { AuthResult } from '@/types/api';

/**
 * Who is signed in, kept only in this page's memory. What survives a reload is a cookie that
 * scripts cannot read; `ensureSession` in lib/api/client exchanges it for a new access token.
 */
let current: (AuthResult & { renewAt: number }) | null = null;

const listeners = new Set<() => void>();

function replace(next: typeof current): void {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Called after every change of who is signed in, or of their names. Returns how to stop. */
export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Renew a little early, so that a long upload is not refused halfway. */
const EARLY_SECONDS = 60;

export function saveSession(result: AuthResult): void {
  forgetOldStorage();
  // Measured from now: the clock of this computer may be wrong
  const lifetime = result.expiresIn - Math.min(EARLY_SECONDS, result.expiresIn / 5);
  replace({ ...result, renewAt: Date.now() + lifetime * 1000 });
}

export function getToken(): string | null {
  return current?.accessToken ?? null;
}

export function getUser(): AuthResult['user'] | null {
  return current?.user ?? null;
}

export function getWorkspace(): AuthResult['workspace'] | null {
  return current?.workspace ?? null;
}

/** Keep the copy in memory up to date after a change. */
export function saveWorkspace(workspace: AuthResult['workspace']): void {
  if (current) replace({ ...current, workspace });
}

export function saveUser(user: AuthResult['user']): void {
  // Never the answer to a request of somebody who has signed out since
  if (current?.user.id === user.id) replace({ ...current, user });
}

export function needsRenewal(): boolean {
  return !!current && Date.now() >= current.renewAt;
}

export function clearSession(): void {
  forgetOldStorage();
  replace(null);
}

export function isAuthenticated(): boolean {
  return current !== null;
}

/** Versions before 2026-12-25 kept the access token where any script could read it. */
function forgetOldStorage(): void {
  for (const name of ['token', 'user', 'workspace']) localStorage.removeItem(`social_connect_${name}`);
}

// --- Other tabs --------------------------------------------------------------------

const CHANNEL = 'social-connect-session';

/** Tell the other tabs that this browser was signed out. */
export function announceSignOut(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage('signed-out');
  channel.close();
}

/** Returns a function that stops listening. */
export function onSignOutElsewhere(react: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = react;
  return () => channel.close();
}

// --- The way back after signing in ---------------------------------------------------

/** Only pages of the dashboard: a link must not be able to send people anywhere else. */
export function safeReturnPath(path: string | null): string {
  return path && /^\/dashboard(?:[/?][^\\]*)?$/.test(path) ? path : '/dashboard';
}

export function loginAddress(options: { ended?: boolean } = {}): string {
  const query = new URLSearchParams();
  if (options.ended) query.set('expired', '1');
  const here = `${window.location.pathname}${window.location.search}`;
  if (here !== '/dashboard' && safeReturnPath(here) === here) query.set('next', here);
  const text = query.toString();
  return `/auth/login${text ? `?${text}` : ''}`;
}
