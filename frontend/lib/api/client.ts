import type { z } from 'zod';
import {
  endpoints,
  errorResponseSchema,
  postIssueSchema,
  type EndpointContract,
  type ErrorCode,
  type PostIssue,
} from '@/lib/contracts';
import { clearSession } from '../auth/session';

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

  if (status === 401 && usedToken) {
    // The token is missing, invalid or expired, so every further request would fail too.
    clearSession();
    window.location.assign('/auth/login?expired=1');
  }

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

/** Call an endpoint. Paths, inputs and outputs all come from its contract. */
export async function request<E extends EndpointContract>(
  endpoint: E,
  options: RequestOptions<E> = {}
): Promise<z.output<E['response']>> {
  const headers = new Headers();
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`);

  const response = await fetch(buildUrl(endpoint, options), {
    method: endpoint.method,
    headers,
    body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  return readResponse(endpoint, response.status, await response.text(), Boolean(options.token));
}
