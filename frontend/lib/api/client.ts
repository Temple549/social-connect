import type { z } from 'zod';
import {
  endpoints,
  errorResponseSchema,
  postIssueSchema,
  type EndpointContract,
  type ErrorCode,
  type PostIssue,
} from '@/lib/contracts';
import { clearSession, getToken, getUser, loginAddress, needsRenewal, saveSession } from '../auth/session';

export { endpoints };

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: ErrorCode,
    /** Messages for individual form fields. */
    public fields: Record<string, string> = {},
    /** Why a post does not fit a platform. */
    public issues: PostIssue[] = []
  ) {
    super(message);
    this.name = 'APIError';
  }
}

/** What to tell the user. Browsers have only technical words for a lost connection. */
export function messageOf(error: unknown): string {
  return error instanceof APIError
    ? error.message
    : 'The server could not be reached. Check your connection and try again.';
}

type Input<S> = S extends z.ZodType ? z.input<S> : never;

export interface RequestOptions<E extends EndpointContract> {
  token?: string;
  params?: Input<E['params']>;
  query?: Input<E['query']>;
  body?: Input<E['body']>;
  /** For endpoints that take a file, instead of `body`. */
  form?: FormData;
}

export function buildUrl(
  endpoint: EndpointContract,
  options: { params?: unknown; query?: unknown } = {}
): string {
  const params = (options.params ?? {}) as Record<string, string>;
  const path = endpoint.path.replace(/:(\w+)/g, (_match, name: string) =>
    encodeURIComponent(params[name])
  );
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== '') search.set(name, String(value));
  }
  const query = search.toString();
  return `${API_BASE_URL}${path}${query ? `?${query}` : ''}`;
}

/** Check a response against its contract, or throw an APIError. */
export function readResponse<E extends EndpointContract>(
  endpoint: E,
  status: number,
  text: string,
  usedToken: boolean
): z.output<E['response']> {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }

  if (status >= 200 && status < 300) {
    const parsed = endpoint.response.safeParse(body);
    if (!parsed.success) {
      console.error(`Unexpected response from ${endpoint.method} ${endpoint.path}`, parsed.error.issues);
      throw new APIError('The server sent an unexpected response. Please try again.', status);
    }
    return parsed.data as z.output<E['response']>;
  }

  // Still refused after renewing, so every further request would fail too
  if (status === 401 && usedToken) goToLogin();

  const parsed = errorResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new APIError(`Request failed with status ${status}`, status);
  }
  const { code, message, data } = parsed.data.error;
  throw new APIError(
    message,
    status,
    code,
    data?.fields as Record<string, string> | undefined,
    postIssueSchema.array().safeParse(data?.issues).data
  );
}

function goToLogin(): void {
  clearSession();
  window.location.assign(loginAddress({ ended: true }));
}

// --- Staying signed in ---------------------------------------------------------------

let renewing: Promise<boolean> | null = null;

/**
 * Exchange this browser's login for a new access token. Resolves to false if the login has
 * ended, and rejects if that could not be found out: a lost connection signs nobody out.
 */
export function renewSession(): Promise<boolean> {
  // Several requests can need this at once; one renewal serves them all
  renewing ??= renew().finally(() => {
    renewing = null;
  });
  return renewing;
}

async function renew(): Promise<boolean> {
  const endpoint = endpoints.renewSession;
  const response = await fetch(buildUrl(endpoint), { method: endpoint.method, credentials: 'include' });
  // 401: ended. 403: the account or workspace was suspended
  if (response.status === 401 || response.status === 403) {
    clearSession();
    return false;
  }
  const { data } = readResponse(endpoint, response.status, await response.text(), false);
  const before = getUser();
  if (before && before.id !== data.user.id) {
    // Someone else signed in from another tab. What this page shows is not theirs
    clearSession();
    window.location.assign('/dashboard');
    throw new APIError('Another account was signed in, so this page is loading again.', 409);
  }
  saveSession(data);
  return true;
}

/** For a page that has just loaded: is anyone signed in? */
export async function ensureSession(): Promise<boolean> {
  return getToken() !== null || renewSession();
}

interface Answer {
  status: number;
  text: string;
}

/**
 * Send a request with an access token that still works. If the server refuses the token, get
 * a new one and send it again. That repeats nothing: the server checks the token first.
 */
export async function sendSignedIn(
  token: string,
  send: (token: string) => Promise<Answer>
): Promise<Answer> {
  // A caller may hold a token from before the last renewal
  // If renewing early fails, the token still has a little time left
  if (needsRenewal() && (await renewSession().catch(keepUnlessReplaced)) === false) return ENDED;
  const used = getToken() ?? token;
  const answer = await send(used);
  if (answer.status !== 401) return answer;

  const newer = getToken();
  if ((newer === null || newer === used) && !(await renewSession())) return answer;
  return send(getToken()!);
}

/** A lost connection is no reason to stop, but a request must never go out for another user. */
function keepUnlessReplaced(error: unknown): true {
  if (getToken() === null) throw error;
  return true;
}

const ENDED: Answer = {
  status: 401,
  text: JSON.stringify({
    error: { code: 'AUTHENTICATION_ERROR', message: 'Your session has ended. Please sign in again.' },
  }),
};

/** Call an endpoint. Paths, inputs and outputs all come from its contract. */
export async function request<E extends EndpointContract>(
  endpoint: E,
  options: RequestOptions<E> = {}
): Promise<z.output<E['response']>> {
  const send = async (token?: string): Promise<Answer> => {
    const headers = new Headers();
    if (options.body !== undefined) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const response = await fetch(buildUrl(endpoint, options), {
      method: endpoint.method,
      headers,
      // For the login cookie. Browsers send it only to the addresses under /auth
      credentials: 'include',
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
    return { status: response.status, text: await response.text() };
  };

  const { status, text } = options.token ? await sendSignedIn(options.token, send) : await send();
  return readResponse(endpoint, status, text, Boolean(options.token));
}
