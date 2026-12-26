import Constants from 'expo-constants';
import type { z } from 'zod';
import {
  APP_NAME,
  postIssueSchema,
  type EndpointContract,
  type ErrorCode,
  type PostIssue,
  type User,
  type Workspace,
} from './contracts';
import { mobileEndpoints } from './contracts/mobile';

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    public readonly status: number,
    public readonly code?: ErrorCode,
    /** Messages for individual form fields. */
    public readonly fields: Record<string, string> = {},
    /** Why a post does not fit a platform. */
    public readonly issues: PostIssue[] = []
  ) {
    super(message);
    this.name = 'ApiError';
  }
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
const RENEW_EARLY_MS = 60_000;
const SESSION_OVER = 'Please sign in again.';

/** Signs the app in. The login lasts for weeks; the access token it renews, for minutes. */
export interface Tokens {
  loginToken: string;
  accessToken: string;
  /** When the access token ends, by this phone's clock. */
  endsAt: number;
}
export interface LoginChange {
  tokens: Tokens;
  /** Sent with a renewal. */
  profile?: { user: User; workspace: Workspace };
}

let tokens: Tokens | null = null;
let onLoginChanged: (next: LoginChange | null) => Promise<void> = async () => {};
let renewing: Promise<void> | null = null;

export const toTokens = (
  loginToken: string,
  { accessToken, expiresIn }: { accessToken: string; expiresIn: number }
): Tokens => ({ loginToken, accessToken, endsAt: Date.now() + expiresIn * 1000 });

export function setTokens(next: Tokens | null): void {
  tokens = next;
}

export function getTokens(): Tokens | null {
  return tokens;
}

/** Called whenever the tokens change, or with null once the login has ended. */
export function setLoginListener(listener: typeof onLoginChanged): void {
  onLoginChanged = listener;
}

interface RawResponse {
  status: number;
  body: unknown;
}

type Input<S> = S extends z.ZodType ? z.input<S> : never;

export interface RequestOptions<E extends EndpointContract> {
  params?: Input<E['params']>;
  query?: Input<E['query']>;
  body?: Input<E['body']>;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function buildUrl(
  endpoint: EndpointContract,
  options: { params?: unknown; query?: unknown }
): string {
  const params = (options.params ?? {}) as Record<string, string>;
  const path = endpoint.path.replace(/:(\w+)/g, (_match, name: string) =>
    encodeURIComponent(params[name])
  );
  const search = Object.entries(options.query ?? {})
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `${BASE_URL}${path}${search ? `?${search}` : ''}`;
}

function toApiError({ status, body }: RawResponse): ApiError {
  const error = (body as { error?: { code?: ErrorCode; message?: string; data?: { fields?: Record<string, string>; issues?: unknown } } } | undefined)
    ?.error;
  // An unexpected server error may carry internal details, so it is not shown as sent.
  if (!error?.message || error.code === 'INTERNAL_SERVER_ERROR') {
    return new ApiError('Something went wrong on our side. Please try again.', status, error?.code);
  }
  const fields = error.data?.fields ?? {};
  const [firstField] = Object.values(fields);
  const issues = postIssueSchema.array().safeParse(error.data?.issues).data;
  return new ApiError(firstField ?? error.message, status, error.code, fields, issues);
}

/**
 * An installed app can be older than the server, so a response with something new in it
 * is still used. Development builds report the difference.
 */
function readBody<E extends EndpointContract>(endpoint: E, response: RawResponse): z.output<E['response']> {
  if (response.status < 200 || response.status >= 300) throw toApiError(response);
  const parsed = endpoint.response.safeParse(response.body);
  if (parsed.success) return parsed.data as z.output<E['response']>;
  if (__DEV__) {
    console.warn(`Unexpected response from ${endpoint.method} ${endpoint.path}`, parsed.error.issues);
  }
  if (typeof response.body !== 'object' || response.body === null) {
    throw new ApiError('The server sent an unexpected response. Please try again.', response.status);
  }
  return response.body as z.output<E['response']>;
}

async function send(
  endpoint: EndpointContract,
  options: { params?: unknown; query?: unknown; body?: unknown },
  accessToken?: string
): Promise<RawResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(buildUrl(endpoint, options), {
      method: endpoint.method,
      signal: controller.signal,
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    return { status: response.status, body: parseJson(await response.text()) };
  } catch {
    throw new ApiError(`Can't reach ${APP_NAME}. Check your connection and try again.`, 0);
  } finally {
    clearTimeout(timer);
  }
}

async function renewTokens(): Promise<void> {
  const used = tokens;
  if (!used) throw new ApiError(SESSION_OVER, 401);

  const { loginToken } = used;
  const endpoint = mobileEndpoints.mobileRenew;
  const response = await send(endpoint, { body: { loginToken } });

  // The user signed out, or into another account, while this was in flight.
  if (tokens !== used) throw new ApiError(SESSION_OVER, 401);

  // Only a clear answer that the login has ended signs someone out, never a network problem.
  if (response.status === 401 || response.status === 403) {
    tokens = null;
    await onLoginChanged(null);
  }
  const result = readBody(endpoint, response).data;
  tokens = toTokens(loginToken, result);
  await onLoginChanged({
    tokens,
    profile: { user: result.user, workspace: result.workspace },
  });
}

/** Requests that need a new access token at the same time share one renewal. */
function renew(): Promise<void> {
  renewing ??= renewTokens().finally(() => {
    renewing = null;
  });
  return renewing;
}

const endsSoon = () => tokens !== null && tokens.endsAt - Date.now() < RENEW_EARLY_MS;

/**
 * For requests that end this app's login and answer with its successor. Renewals wait meanwhile:
 * one that used the old login at the wrong moment would sign the person out.
 */
export async function replaceLogin(
  endpoint: EndpointContract & {
    response: z.ZodType<{ data: { loginToken: string } }>;
  },
  body: object = {}
): Promise<void> {
  if (renewing) await renewing;
  if (endsSoon()) await renew();
  const used = tokens;
  if (!used) throw new ApiError(SESSION_OVER, 401);

  const replacing = (async () => {
    const request = { body: { ...body, loginToken: used.loginToken } };
    const response = await send(endpoint, request, used.accessToken);
    const { loginToken } = readBody(endpoint, response).data;
    if (tokens !== used) return;
    tokens = { ...used, loginToken };
    await onLoginChanged({ tokens });
  })();
  renewing = replacing
    .catch(() => {})
    .finally(() => {
      renewing = null;
    });
  return replacing;
}

/** Runs a request, renewing the access token once if the server says it has expired. */
async function withSession(
  attempt: (accessToken: string) => Promise<RawResponse>
): Promise<RawResponse> {
  const current = tokens;
  if (!current) throw new ApiError(SESSION_OVER, 401);

  const response = await attempt(current.accessToken);
  if (response.status !== 401) return response;

  // Another request may already have renewed the token this one was sent with.
  if (tokens === current) await renew();
  if (!tokens) throw new ApiError(SESSION_OVER, 401);
  return attempt(tokens.accessToken);
}

/** Call an endpoint. Paths, inputs and outputs all come from its contract. */
export async function request<E extends EndpointContract>(
  endpoint: E,
  options: RequestOptions<E> = {}
): Promise<z.output<E['response']>> {
  const response =
    endpoint.access === 'public'
      ? await send(endpoint, options)
      : await withSession((accessToken) => send(endpoint, options, accessToken));
  return readBody(endpoint, response);
}

/** Uses XMLHttpRequest because fetch cannot report upload progress. */
export async function upload<E extends EndpointContract>(
  endpoint: E,
  params: Input<E['params']>,
  createForm: () => Promise<FormData>,
  onProgress: (fraction: number) => void = () => {}
): Promise<z.output<E['response']>> {
  // Renewed first if it is about to end, so that a large file is not sent twice.
  if (endsSoon()) await renew();
  const response = await withSession(async (accessToken) => {
    const form = await createForm();
    return new Promise<RawResponse>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const fail = () => reject(new ApiError('The upload was interrupted. Please try again.', 0));

      xhr.open(endpoint.method, buildUrl(endpoint, { params }));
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
  });
  return readBody(endpoint, response);
}
