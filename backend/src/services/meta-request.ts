import { AppError } from '../errors';
import type { ErrorCode } from '../contracts';
import { graphRequest } from './publishing/graph-request';
import { PublishError, PublishStage } from './publishing/publish-error';

export type MetaFailure =
  | 'limited'
  /** The account must be connected again. */
  | 'reconnect'
  | 'permission'
  /** The request itself was refused; repeating it will not help. */
  | 'rejected'
  | 'unavailable'
  /** Something was sent, but Meta did not say whether it took effect. */
  | 'unclear';

/** A failed Meta call outside publishing, with a message written for the user. */
export class MetaRequestError extends AppError {
  constructor(
    readonly reason: MetaFailure,
    message: string,
    code: ErrorCode,
    status: number,
    data?: Record<string, unknown>
  ) {
    super(message, code, status, true, data);
  }
}

function explain(error: PublishError): MetaRequestError {
  const { retryAfterMs } = error.details;
  if (error.kind === 'ambiguous') {
    return new MetaRequestError(
      'unclear',
      'Meta did not confirm this. Check the platform before you try again.',
      'EXTERNAL_SERVICE_ERROR',
      502
    );
  }
  if (error.kind === 'auth') {
    // Not 401: that would sign the user out of Social Connect.
    return new MetaRequestError(
      'reconnect',
      'Meta no longer accepts this connection. Reconnect the account.',
      'CONFLICT',
      409
    );
  }
  if (error.code === 'RATE_LIMITED') {
    return new MetaRequestError(
      'limited',
      'Meta is limiting requests. Please try again later.',
      'RATE_LIMIT_EXCEEDED',
      429,
      retryAfterMs ? { retryAfter: Math.ceil(retryAfterMs / 1000) } : undefined
    );
  }
  if (error.code === 'PERMISSION_DENIED') {
    return new MetaRequestError(
      'permission',
      'This account does not have permission for this. Reconnect it and allow every permission.',
      'AUTHORIZATION_ERROR',
      403
    );
  }
  return error.kind === 'rejected'
    ? new MetaRequestError('rejected', 'Meta did not accept the request.', 'VALIDATION_ERROR', 400)
    : new MetaRequestError('unavailable', 'Meta is not available right now. Please try again.', 'EXTERNAL_SERVICE_ERROR', 502);
}

export async function metaRequest(input: {
  method?: 'GET' | 'POST';
  path: string;
  query?: Record<string, string>;
  fields?: Record<string, string>;
  accessToken: string;
}): Promise<Record<string, unknown>> {
  const { method = 'GET', path, query, fields, accessToken } = input;
  // Everything that writes may have taken effect even when no answer arrives.
  const stage: PublishStage = method === 'POST' ? 'submit' : 'prepare';
  try {
    return await graphRequest({
      stage,
      method,
      path: query ? `${path}?${new URLSearchParams(query)}` : path,
      accessToken,
      fields,
    });
  } catch (error) {
    throw error instanceof PublishError ? explain(error) : error;
  }
}

/**
 * Read a list page by page. The cursor is used, not the "next" link, so the host cannot
 * change. `complete` is false when the list was longer than `maxPages`.
 */
export async function readMetaList(input: {
  path: string;
  query: Record<string, string>;
  accessToken: string;
  maxPages: number;
}): Promise<{ items: Array<Record<string, unknown>>; complete: boolean }> {
  const items: Array<Record<string, unknown>> = [];
  let after: string | undefined;
  for (let page = 0; page < input.maxPages; page += 1) {
    const body = await metaRequest({
      path: input.path,
      query: { ...input.query, ...(after ? { after } : {}) },
      accessToken: input.accessToken,
    });
    const list = listIn(body);
    items.push(...list.items);
    if (!list.after) return { items, complete: true };
    after = list.after;
  }
  return { items, complete: false };
}

/** The objects in a Graph API list, and the cursor of the next page if there is one. */
export function listIn(value: unknown): { items: Array<Record<string, unknown>>; after?: string } {
  const { data, paging } = (value ?? {}) as {
    data?: unknown;
    paging?: { next?: unknown; cursors?: { after?: unknown } };
  };
  const after = paging?.next ? paging.cursors?.after : undefined;
  return {
    items: Array.isArray(data) ? data.filter((item) => typeof item === 'object' && item !== null) : [],
    ...(typeof after === 'string' ? { after } : {}),
  };
}
