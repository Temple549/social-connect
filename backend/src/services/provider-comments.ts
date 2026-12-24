import { MetaRequestError } from './meta-request';

/** At most this many pages of comments are read for one post. */
export const MAX_COMMENT_PAGES = 10;

export function parseProviderDate(value: unknown): Date | undefined {
  const date = typeof value === 'string' ? new Date(value) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

/** The ID of a reply that was just sent. Without one, nobody knows whether it is public. */
export function replyId(body: Record<string, unknown>): string {
  if (typeof body.id === 'string' && body.id) return body.id;
  throw new MetaRequestError(
    'unclear',
    'Meta did not confirm this. Check the platform before you try again.',
    'EXTERNAL_SERVICE_ERROR',
    502
  );
}
