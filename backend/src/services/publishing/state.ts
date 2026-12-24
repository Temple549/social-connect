import type { ContentStatus, PublicationStatus } from '../../contracts';
import { ConflictError } from '../../errors';

/**
 * Every allowed change of a publication's status. Anything not listed is refused.
 * `published` has no way out. `needs_review` leaves only when the outcome is known.
 */
export const PUBLICATION_TRANSITIONS: Record<PublicationStatus, readonly PublicationStatus[]> = {
  pending: ['pending', 'queued', 'publishing', 'failed'],
  queued: ['pending', 'queued', 'publishing', 'failed', 'published'],
  publishing: ['queued', 'published', 'failed', 'needs_review'],
  needs_review: ['published', 'failed'],
  failed: ['pending', 'queued'],
  published: [],
};

export function canTransition(from: PublicationStatus, to: PublicationStatus): boolean {
  return PUBLICATION_TRANSITIONS[from].includes(to);
}

/** The statuses a publication may have before moving to `to`, for use in a query filter. */
export function sourcesOf(
  to: PublicationStatus,
  allowed: readonly PublicationStatus[]
): PublicationStatus[] {
  for (const from of allowed) {
    if (!canTransition(from, to)) {
      throw new Error(`A publication cannot go from ${from} to ${to}.`);
    }
  }
  return [...allowed];
}

/** First match wins: what still needs attention outranks what is finished. */
const CONTENT_PRIORITY: ReadonlyArray<readonly [PublicationStatus, ContentStatus]> = [
  ['publishing', 'publishing'],
  ['needs_review', 'needs_review'],
  ['queued', 'queued'],
  ['pending', 'scheduled'],
  ['failed', 'failed'],
  ['published', 'published'],
];

/** A post's status follows from its publications; with none it is a draft. */
export function contentStatusFrom(statuses: readonly PublicationStatus[]): ContentStatus {
  return CONTENT_PRIORITY.find(([status]) => statuses.includes(status))?.[1] ?? 'draft';
}

const LOCKED: ReadonlySet<ContentStatus> = new Set(['queued', 'publishing', 'needs_review']);

/** Refuse edits while a post may be on its way out: what was sent must stay what is stored. */
export function assertEditable(status: ContentStatus): void {
  if (LOCKED.has(status)) {
    throw new ConflictError('This post cannot be changed while it is being published or checked.');
  }
}
