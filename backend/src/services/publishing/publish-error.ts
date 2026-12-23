/**
 * What a failure means for the post:
 * - retry:     certainly not published, and trying later may work
 * - rejected:  certainly not published, and trying again will not help
 * - auth:      rejected because the account must be reconnected
 * - ambiguous: it may have been published, so it must never simply be sent again
 */
export type PublishErrorKind = 'retry' | 'rejected' | 'auth' | 'ambiguous';

/** prepare: nothing can be public yet. submit: the call that makes the post public. */
export type PublishStage = 'prepare' | 'submit';

const STATUS_BY_KIND: Record<PublishErrorKind, number> = {
  retry: 503,
  rejected: 400,
  auth: 401,
  ambiguous: 502,
};

export class PublishError extends Error {
  readonly status: number;

  constructor(
    readonly kind: PublishErrorKind,
    /** Stable code, stored and shown to the client. */
    readonly code: string,
    /** Written for the user. Never contains Meta's own text. */
    message: string,
    readonly details: { retryAfterMs?: number; httpStatus?: number; providerCode?: number } = {},
    status?: number
  ) {
    super(message);
    this.name = 'PublishError';
    this.status = status ?? STATUS_BY_KIND[kind];
  }
}

export const unclearOutcome = (
  details?: PublishError['details']
): PublishError =>
  new PublishError(
    'ambiguous',
    'OUTCOME_UNKNOWN',
    'Meta did not confirm whether the post was published.',
    details
  );
