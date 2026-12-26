import { Types } from 'mongoose';
import { log } from '../config/logger';
import { publishingConfig } from '../config/publishing';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { publishFacebookContent, reconcileFacebookPublication } from './facebook.service';
import { getInstagramPermalink, publishInstagramContent, reconcileInstagramPublication } from './instagram.service';
import { ClaimedPublication, PublicationService, StoredPublication } from './PublicationService';
import { accessTokenFor, type PublishHooks, type ReconcileResult } from './publishing/provider';
import { PublishError } from './publishing/publish-error';

export type RunResult =
  /** Not ours to run: already handled, not due, rescheduled, or owned by another worker. */
  | 'skipped'
  | 'published'
  | 'retry'
  | 'failed'
  /** The outcome is unknown and will be checked before anything else happens. */
  | 'checking'
  | 'needs_review';

export interface PublicationReference {
  publicationId: Types.ObjectId;
  workspaceId: Types.ObjectId;
  operationId: string;
}

class LeaseLostError extends Error {}

const describe = (claim: StoredPublication) => ({
  publicationId: claim._id.toString(),
  operationId: claim.operationId,
  workspaceId: claim.workspace.toString(),
  platform: claim.platform,
  attempt: claim.attempts,
});

/** Exponential backoff with jitter, never sooner than Meta asked. */
export function retryDelayMs(attempt: number, retryAfterMs = 0, random = Math.random()): number {
  const { retryBaseMs, retryMaxMs } = publishingConfig;
  const backoff = Math.min(retryBaseMs * 2 ** (attempt - 1), retryMaxMs);
  return Math.round(Math.max(backoff * (0.5 + random / 2), retryAfterMs * (1 + random / 10)));
}

/** Renew the lease while work is in progress. Returns a function that stops it. */
function keepLease(claim: ClaimedPublication): () => void {
  const timer = setInterval(() => {
    PublicationService.renewLease(claim).catch((error: unknown) => {
      log.warn('Could not renew a publishing lease', {
        ...describe(claim),
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    });
  }, publishingConfig.heartbeatMs);
  timer.unref();
  return () => clearInterval(timer);
}

/** Losing a confirmed success would leave the outcome to a later check, so try hard to save it. */
async function saveSuccess(claim: ClaimedPublication, platformPostId: string | null): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      if (!(await PublicationService.markPublished(claim, platformPostId))) {
        log.error('A published post could not be recorded', { ...describe(claim), platformPostId });
      }
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

/** Save the link to an Instagram post. The post is already public, so failing here only means no link. */
async function saveLink(claim: ClaimedPublication): Promise<void> {
  if (claim.platform !== 'instagram') return;
  try {
    const published = await Publication.findOne({ _id: claim._id, operationId: claim.operationId, status: 'published' })
      .select('platformPostId')
      .lean();
    if (!published?.platformPostId) return;
    const accessToken = await accessTokenFor(claim.socialAccount, claim.workspace);
    const permalink = await getInstagramPermalink(published.platformPostId, accessToken);
    if (permalink) await Publication.updateOne({ _id: claim._id, status: 'published' }, { $set: { permalink } });
  } catch (error) {
    log.warn('Could not get the link to a published post', {
      ...describe(claim),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}

/** Queue another attempt, or fail when none are left. Only for posts certainly not published. */
async function retryOrFail(claim: ClaimedPublication, error: PublishError): Promise<RunResult> {
  const { retryAfterMs = 0 } = error.details;
  if (claim.attempts >= publishingConfig.maxAttempts || retryAfterMs > publishingConfig.maxRetryAfterMs) {
    await PublicationService.markFailed(claim, {
      code: error.code,
      message: `${error.message} It was not published. You can reschedule it.`,
    });
    return 'failed';
  }
  const retryAt = new Date(Date.now() + retryDelayMs(claim.attempts, retryAfterMs));
  await PublicationService.scheduleRetry(claim, retryAt, {
    code: error.code,
    message: `${error.message} Trying again automatically.`,
  });
  return 'retry';
}

/** A video or Reel on Facebook can be asked about by its ID, so it is given more time. */
const checkDelaysFor = ({ platform, providerContainerId }: ClaimedPublication): readonly number[] =>
  platform === 'facebook' && providerContainerId
    ? publishingConfig.videoCheckDelaysMs
    : publishingConfig.reconcileDelaysMs;

/** Leave the publication unowned until its next check, or hand it to the user after the last. */
async function checkLater(claim: ClaimedPublication, isPreparing = false): Promise<RunResult> {
  const delay = checkDelaysFor(claim)[claim.reconcileAttempts ?? 0];
  if (delay === undefined) {
    await PublicationService.markNeedsReview(claim, {
      code: isPreparing ? 'VIDEO_PROCESSING' : 'OUTCOME_UNKNOWN',
      message: isPreparing
        ? 'Facebook has been preparing this video for a long time. Check the Page, then tell us what you see.'
        : 'We could not confirm whether this post was published. Check the account, then tell us what you see.',
    });
    return 'needs_review';
  }
  await PublicationService.awaitReconciliation(
    claim,
    new Date(Date.now() + delay),
    isPreparing
      ? { code: 'VIDEO_PROCESSING', message: 'Facebook is preparing the video. This can take some minutes.' }
      : { code: 'OUTCOME_UNKNOWN', message: 'Meta did not confirm this post. Checking whether it was published.' }
  );
  return 'checking';
}

async function handleFailure(claim: ClaimedPublication, error: unknown): Promise<RunResult> {
  if (error instanceof LeaseLostError) {
    log.warn('Stopped before sending: another worker took over', describe(claim));
    return 'skipped';
  }
  if (!(error instanceof PublishError)) {
    // Our own fault, such as a database error. The saved record shows whether the post
    // was sent, so leave it for recovery to decide.
    log.error('Publishing stopped unexpectedly', {
      ...describe(claim),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return 'checking';
  }

  const { httpStatus, providerCode } = error.details;
  const details = { errorCode: error.code, httpStatus, providerCode };
  switch (error.kind) {
    case 'ambiguous': {
      const result = await checkLater(claim);
      await PublicationService.finishAttempt(claim, 'unknown', details);
      return result;
    }
    case 'retry': {
      const result = await retryOrFail(claim, error);
      await PublicationService.finishAttempt(claim, result === 'retry' ? 'retry' : 'failed', details);
      return result;
    }
    case 'auth':
      if (providerCode !== undefined || httpStatus !== undefined) {
        await SocialAccount.updateOne(
          { _id: claim.socialAccount, workspace: claim.workspace, status: 'connected' },
          { $set: { status: 'expired', problemSince: new Date() } }
        );
      }
    // falls through
    case 'rejected':
      await PublicationService.markFailed(claim, { code: error.code, message: error.message });
      await PublicationService.finishAttempt(claim, 'failed', details);
      return 'failed';
  }
}

/** Publish one publication, if this process can get ownership of it. Safe to call repeatedly. */
export async function runPublication(reference: PublicationReference): Promise<RunResult> {
  const claim = await PublicationService.claim(
    reference.publicationId,
    reference.workspaceId,
    reference.operationId
  );
  if (!claim) return 'skipped';

  const stopHeartbeat = keepLease(claim);
  try {
    await PublicationService.syncContentStatus(claim.content, claim.workspace);
    const hooks: PublishHooks = {
      containerId: claim.providerContainerId,
      async beforeSubmit(submittedText) {
        if (!(await PublicationService.markSubmitting(claim, submittedText))) throw new LeaseLostError();
      },
      async saveContainer(containerId) {
        claim.providerContainerId = containerId ?? undefined;
        if (!(await PublicationService.saveContainer(claim, containerId))) throw new LeaseLostError();
      },
      async saveAcceptedVideo(videoId) {
        claim.providerContainerId = videoId;
        if (!(await PublicationService.saveAcceptedVideo(claim, videoId))) {
          log.error('A video that Facebook accepted could not be recorded', { ...describe(claim), videoId });
        }
      },
    };
    const publish = claim.platform === 'facebook' ? publishFacebookContent : publishInstagramContent;

    let result: RunResult;
    try {
      const sent = await publish(
        {
          workspaceId: claim.workspace,
          contentId: claim.content,
          socialAccountId: claim.socialAccount,
          asReel: claim.asReel,
        },
        hooks
      );
      if (sent.isPreparing) {
        // Nothing is published yet. Recovery asks from now on, and finishes this attempt
        result = await checkLater(claim, true);
      } else {
        await saveSuccess(claim, sent.platformPostId);
        await PublicationService.finishAttempt(claim, 'published', { platformPostId: sent.platformPostId });
        result = 'published';
      }
    } catch (error) {
      result = await handleFailure(claim, error);
    }

    await PublicationService.syncContentStatus(claim.content, claim.workspace);
    if (result === 'published') await saveLink(claim);
    log.info('Publishing attempt finished', { ...describe(claim), result });
    return result;
  } finally {
    stopHeartbeat();
  }
}

async function askProvider(claim: ClaimedPublication): Promise<ReconcileResult> {
  const reconcile =
    claim.platform === 'facebook' ? reconcileFacebookPublication : reconcileInstagramPublication;
  try {
    return await reconcile({
      workspaceId: claim.workspace,
      socialAccountId: claim.socialAccount,
      submittedAt: claim.submittedAt!,
      submittedText: claim.submittedText ?? '',
      containerId: claim.providerContainerId,
      asReel: claim.asReel,
      lastCheck: (claim.reconcileAttempts ?? 0) >= checkDelaysFor(claim).length,
    });
  } catch (error) {
    log.warn('Could not check a publishing outcome', {
      ...describe(claim),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return { outcome: 'unknown' };
  }
}

/**
 * Settle a publication whose worker stopped or whose result was unclear. Nothing is
 * sent from here; at most the publication goes back to the queue, and only when it is
 * certain that it was not published.
 */
export async function reconcilePublication(publicationId: Types.ObjectId): Promise<RunResult> {
  const claim = await PublicationService.claimForReconciliation(publicationId);
  if (!claim) return 'skipped';

  const stopHeartbeat = keepLease(claim);
  try {
    let result: RunResult;
    if (!claim.submittedAt) {
      result = await retryOrFail(
        claim,
        new PublishError('retry', 'WORKER_STOPPED', 'Publishing was interrupted before the post was sent.')
      );
      await PublicationService.finishAttempt(claim, 'abandoned', { errorCode: 'WORKER_STOPPED' });
    } else {
      const answer = await askProvider(claim);
      if (answer.outcome === 'published') {
        await saveSuccess(claim, answer.platformPostId);
        await PublicationService.finishAttempt(claim, 'published', {
          ...(answer.platformPostId ? { platformPostId: answer.platformPostId } : {}),
        });
        result = 'published';
      } else if (answer.outcome === 'not_published') {
        result = answer.canRetry
          ? await retryOrFail(
              claim,
              new PublishError('retry', 'NOT_PUBLISHED', 'Meta confirmed that the post did not go out.')
            )
          : 'failed';
        if (!answer.canRetry) {
          await PublicationService.markFailed(
            claim,
            answer.reason ?? {
              code: 'NOT_PUBLISHED',
              message: 'Meta could not publish this post. You can reschedule it.',
            }
          );
        }
        await PublicationService.finishAttempt(claim, 'failed', { errorCode: answer.reason?.code ?? 'NOT_PUBLISHED' });
      } else {
        result = await checkLater(claim, answer.outcome === 'preparing');
      }
    }

    await PublicationService.syncContentStatus(claim.content, claim.workspace);
    if (result === 'published') await saveLink(claim);
    log.info('Publishing outcome checked', { ...describe(claim), result });
    return result;
  } finally {
    stopHeartbeat();
  }
}

/** Publications that are due for an outcome check, oldest first. */
export async function findUnsettledPublications(limit = 50): Promise<StoredPublication[]> {
  return Publication.find({ status: 'publishing', leaseExpiresAt: { $lte: new Date() } })
    .sort({ leaseExpiresAt: 1 })
    .limit(limit)
    .lean<StoredPublication[]>();
}
