import Constants from 'expo-constants';

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    public readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

function resolveBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/+$/, '');

  // In development the API runs on the same computer as Expo, which the phone already knows.
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (__DEV__) return `http://${devHost ?? 'localhost'}:5000/api/v1`;

  throw new Error('EXPO_PUBLIC_API_URL must be set for production builds.');
}

const BASE_URL = resolveBaseUrl();
const REQUEST_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;

let tokens: Tokens | null = null;
let onTokensChanged: (next: Tokens | null) => Promise<void> = async () => {};
let refreshing: Promise<void> | null = null;
let clockOffsetMs = 0;

/** Current time according to the server, so a wrong phone clock cannot break "publish now". */
export function serverNow(): Date {
  return new Date(Date.now() + clockOffsetMs);
}

export function setTokens(next: Tokens | null): void {
  tokens = next;
}

export function getTokens(): Tokens | null {
  return tokens;
}

/** Called with new tokens after a refresh, or with null once the session is over. */
export function setTokenListener(listener: typeof onTokensChanged): void {
  onTokensChanged = listener;
}

interface RawResponse {
  status: number;
  body: unknown;
}

function messageFrom({ status, body }: RawResponse): string {
  // Server errors may carry internal details, so only client errors are shown as sent.
  if (status < 500 && typeof body === 'object' && body !== null && 'message' in body) {
    return String(body.message);
  }
  return 'Something went wrong on our side. Please try again.';
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function send(path: string, init: RequestInit, accessToken?: string): Promise<RawResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
    });
    const text = await response.text();
    const serverDate = Date.parse(response.headers.get('date') ?? '');
    if (!Number.isNaN(serverDate)) clockOffsetMs = serverDate - Date.now();

    return { status: response.status, body: parseJson(text) };
  } catch {
    throw new ApiError("Can't reach Social Connect. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }
}

async function refreshTokens(): Promise<void> {
  const used = tokens;
  if (!used) throw new ApiError('Please sign in again.', 401);

  const response = await send('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: used.refreshToken }),
  });

  // The user signed out, or into another account, while this was in flight.
  if (tokens !== used) throw new ApiError('Please sign in again.', 401);

  if (response.status === 200) {
    tokens = response.body as Tokens;
    await onTokensChanged(tokens);
    return;
  }

  if (response.status === 401) {
    tokens = null;
    await onTokensChanged(null);
  }
  throw new ApiError(messageFrom(response), response.status);
}

/** Runs a request, renewing the access token once if the server says it has expired. */
async function withSession(attempt: (accessToken: string) => Promise<RawResponse>): Promise<unknown> {
  const current = tokens;
  if (!current) throw new ApiError('Please sign in again.', 401);

  let response = await attempt(current.accessToken);
  if (response.status === 401) {
    // Another request may already have renewed the token this one was sent with.
    if (tokens === current) {
      refreshing ??= refreshTokens().finally(() => {
        refreshing = null;
      });
      await refreshing;
    }
    if (!tokens) throw new ApiError('Please sign in again.', 401);
    response = await attempt(tokens.accessToken);
  }

  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(messageFrom(response), response.status);
  }
  return response.body;
}

export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const init = { method, body: body === undefined ? undefined : JSON.stringify(body) };
  return (await withSession((accessToken) => send(path, init, accessToken))) as T;
}

export async function publicRequest<T>(path: string, body: unknown): Promise<T> {
  const response = await send(path, { method: 'POST', body: JSON.stringify(body) });
  if (response.status < 200 || response.status >= 300) {
    throw new ApiError(messageFrom(response), response.status);
  }
  return response.body as T;
}

/** Uses XMLHttpRequest because fetch cannot report upload progress. */
export async function upload<T>(
  path: string,
  createForm: () => Promise<FormData>,
  onProgress: (fraction: number) => void
): Promise<T> {
  return (await withSession(async (accessToken) => {
    const form = await createForm();
    return new Promise<RawResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const fail = () => reject(new ApiError('The upload was interrupted. Please try again.', 0));

      xhr.open('POST', `${BASE_URL}${path}`);
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total);
      };
      xhr.onload = () => resolve({ status: xhr.status, body: parseJson(xhr.responseText) });
      xhr.onerror = fail;
      xhr.ontimeout = fail;
      xhr.send(form);
    });
  })) as T;
}
