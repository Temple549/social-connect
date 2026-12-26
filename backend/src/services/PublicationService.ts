import { randomUUID } from 'node:crypto';
import { ClientSession, Types, UpdateQuery } from 'mongoose';
import { publishingConfig } from '../config/publishing';
import { Content } from '../models/Content';
import { IPublication, Publication } from '../models/Publication';
import { AttemptOutcome, IPublicationAttempt, PublicationAttempt } from '../models/PublicationAttempt';
import { contentStatusFrom, sourcesOf } from './publishing/state';

export type StoredPublication = IPublication & { _id: Types.ObjectId };

/** A publication this process currently owns. Writes work only while `leaseOwner` still matches. */
export type ClaimedPublication = StoredPublication & {
  operationId: string;
  leaseOwner: string;
};

export interface SafeError {
  code: string;
  message: string;
}

/** Workers and servers can disagree slightly about the time. */
const CLOCK_TOLERANCE_MS = 1_000;

const clearedOperation = {
  error: 1,
  nextAttemptAt: 1,
  lastAttemptAt: 1,
  leaseOwner: 1,
  leaseExpiresAt: 1,
  submittedAt: 1,
  submittedText: 1,
  providerContainerId: 1,
  reconcileAttempts: 1,
  platformPostId: 1,
  permalink: 1,
  publishedAt: 1,
  settledAt: 1,
  nextSyncAt: 1,
} as const;

const releasedLease = { leaseOwner: 1, leaseExpiresAt: 1 } as const;

/** Apply a change only if this process still owns the publication. */
async function updateOwned(
  claim: ClaimedPublication,
  update: UpdateQuery<IPublication>,
  extraFilter: Record<string, unknown> = {}
): Promise<boolean> {
  const result = await Publication.updateOne(
    { _id: claim._id, status: 'publishing', leaseOwner: claim.leaseOwner, ...extraFilter },
    update,
    { runValidators: true }
  );
  return result.matchedCount === 1;
}

export const PublicationService = {
  /**
   * Create the publication for one platform, or start a new operation on one that
   * has not been published. Returns null if it changed to a status that forbids this.
   */
  async startOperation(
    input: {
      workspace: Types.ObjectId;
      content: Types.ObjectId;
      socialAccount: Types.ObjectId;
      platformAccountId: string;
      platform: IPublication['platform'];
      asReel: boolean;
      dueAt: Date;
      immediate: boolean;
    },
    existing: StoredPublication | undefined,
    session: ClientSession
  ): Promise<StoredPublication | null> {
    const status = input.immediate ? 'queued' : 'pending';
    const operation = {
      socialAccount: input.socialAccount,
      platformAccountId: input.platformAccountId,
      asReel: input.asReel,
      status,
      operationId: randomUUID(),
      dueAt: input.dueAt,
      attempts: 0,
    } as const;

    if (!existing) {
      const [created] = await Publication.create(
        [{ workspace: input.workspace, content: input.content, platform: input.platform, ...operation }],
        { session }
      );
      return created.toObject() as StoredPublication;
    }
    return Publication.findOneAndUpdate(
      {
        _id: existing._id,
        workspace: input.workspace,
        status: { $in: sourcesOf(status, ['pending', 'queued', 'failed']) },
      },
      { $set: operation, $unset: clearedOperation },
      { returnDocument: 'after', runValidators: true, session }
    ).lean<StoredPublication>();
  },

  /**
   * Take ownership in order to publish. MongoDB applies this to one document at a
   * time, so of any number of workers exactly one gets the claim.
   */
  async claim(
    publicationId: Types.ObjectId,
    workspaceId: Types.ObjectId,
    operationId: string
  ): Promise<ClaimedPublication | null> {
    const now = new Date();
    const claimed = await Publication.findOneAndUpdate(
      {
        _id: publicationId,
        workspace: workspaceId,
        operationId,
        status: { $in: sourcesOf('publishing', ['pending', 'queued']) },
        dueAt: {
          $lte: new Date(now.getTime() + CLOCK_TOLERANCE_MS),
          $gte: new Date(now.getTime() - publishingConfig.maxLatenessMs),
        },
        attempts: { $lt: publishingConfig.maxAttempts },
      },
      {
        $set: {
          status: 'publishing',
          leaseOwner: randomUUID(),
          leaseExpiresAt: new Date(now.getTime() + publishingConfig.leaseMs),
          lastAttemptAt: now,
        },
        $inc: { attempts: 1 },
        $unset: { error: 1, nextAttemptAt: 1, submittedAt: 1, submittedText: 1, reconcileAttempts: 1 },
      },
      { returnDocument: 'after', runValidators: true }
    ).lean<ClaimedPublication>();

    if (claimed) {
      await PublicationAttempt.create({
        workspace: claimed.workspace,
        publication: claimed._id,
        operationId: claimed.operationId,
        number: claimed.attempts,
        leaseOwner: claimed.leaseOwner,
        outcome: 'running',
        startedAt: now,
      });
    }
    return claimed;
  },

  /** Take over a publication whose worker stopped, or whose outcome is due for a check. */
  async claimForReconciliation(publicationId: Types.ObjectId): Promise<ClaimedPublication | null> {
    const now = new Date();
    return Publication.findOneAndUpdate(
      { _id: publicationId, status: 'publishing', leaseExpiresAt: { $lte: now } },
      {
        $set: {
          leaseOwner: randomUUID(),
          leaseExpiresAt: new Date(now.getTime() + publishingConfig.leaseMs),
        },
        $inc: { reconcileAttempts: 1 },
      },
      { returnDocument: 'after' }
    ).lean<ClaimedPublication>();
  },

  async renewLease(claim: ClaimedPublication): Promise<boolean> {
    return updateOwned(claim, {
      $set: { leaseExpiresAt: new Date(Date.now() + publishingConfig.leaseMs) },
    });
  },

  async saveContainer(claim: ClaimedPublication, providerContainerId: string | null): Promise<boolean> {
    return updateOwned(
      claim,
      providerContainerId ? { $set: { providerContainerId } } : { $unset: { providerContainerId: 1 } }
    );
  },

  /**
   * Remember the video that Facebook accepted. This also works after the lease was lost: without
   * the ID, whoever took over could only guess what became of it.
   */
  async saveAcceptedVideo(claim: ClaimedPublication, videoId: string): Promise<boolean> {
    const result = await Publication.updateOne(
      { _id: claim._id, operationId: claim.operationId, status: 'publishing' },
      { $set: { providerContainerId: videoId } }
    );
    return result.matchedCount === 1;
  },

  /**
   * Record that the post is about to be sent. The caller must not send it if this
   * returns false: another worker may already have taken over.
   */
  async markSubmitting(claim: ClaimedPublication, submittedText: string): Promise<boolean> {
    const now = new Date();
    const owned = await updateOwned(
      claim,
      {
        $set: {
          submittedAt: now,
          submittedText,
          leaseExpiresAt: new Date(now.getTime() + publishingConfig.leaseMs),
        },
      },
      { leaseExpiresAt: { $gt: now } }
    );
    if (owned) {
      await PublicationAttempt.updateOne(
        { operationId: claim.operationId, number: claim.attempts },
        { $set: { submittedAt: now } }
      );
    }
    return owned;
  },

  /**
   * Record a confirmed success. This also works after the lease was lost, because a
   * confirmation from Meta outranks whatever another worker assumed meanwhile.
   */
  async markPublished(claim: ClaimedPublication, platformPostId: string | null): Promise<boolean> {
    const result = await Publication.updateOne(
      {
        _id: claim._id,
        operationId: claim.operationId,
        status: { $in: sourcesOf('published', ['publishing', 'queued', 'needs_review']) },
      },
      {
        $set: {
          status: 'published',
          publishedAt: claim.submittedAt ?? new Date(),
          settledAt: new Date(),
          ...(platformPostId ? { platformPostId } : {}),
        },
        $unset: { error: 1, nextAttemptAt: 1, ...releasedLease },
      },
      { runValidators: true }
    );
    return result.matchedCount === 1;
  },

  async markFailed(claim: ClaimedPublication, error: SafeError): Promise<boolean> {
    return updateOwned(claim, {
      $set: { status: 'failed', settledAt: new Date(), error },
      $unset: { nextAttemptAt: 1, ...releasedLease },
    });
  },

  /** Plan another attempt of the same operation. Only for posts that were certainly not published. */
  async scheduleRetry(claim: ClaimedPublication, retryAt: Date, error: SafeError): Promise<boolean> {
    return updateOwned(claim, {
      $set: { status: 'queued', dueAt: retryAt, nextAttemptAt: retryAt, error },
      $unset: { submittedAt: 1, submittedText: 1, reconcileAttempts: 1, ...releasedLease },
    });
  },

  /** Keep the publication in `publishing`, with no owner, until its outcome is checked. */
  async awaitReconciliation(claim: ClaimedPublication, checkAt: Date, error: SafeError): Promise<boolean> {
    return updateOwned(claim, {
      $set: { leaseExpiresAt: checkAt, error },
      $unset: { leaseOwner: 1 },
    });
  },

  async markNeedsReview(claim: ClaimedPublication, error: SafeError): Promise<boolean> {
    return updateOwned(claim, {
      $set: { status: 'needs_review', settledAt: new Date(), error },
      $unset: { nextAttemptAt: 1, ...releasedLease },
    });
  },

  /** Fail a post that is too late to publish without asking. */
  async failMissed(publication: StoredPublication, error: SafeError): Promise<boolean> {
    const result = await Publication.updateOne(
      {
        _id: publication._id,
        operationId: publication.operationId,
        status: { $in: sourcesOf('failed', ['pending', 'queued']) },
        dueAt: { $lt: new Date(Date.now() - publishingConfig.maxLatenessMs) },
      },
      { $set: { status: 'failed', settledAt: new Date(), error }, $unset: { nextAttemptAt: 1 } }
    );
    return result.matchedCount === 1;
  },

  /** The user's answer about a post whose outcome Meta could not confirm. */
  async resolveReview(
    publicationId: string,
    workspaceId: string,
    outcome: 'published' | 'not_published'
  ): Promise<StoredPublication | null> {
    const status = outcome === 'published' ? 'published' : 'failed';
    const current = await Publication.findOne({
      _id: publicationId,
      workspace: workspaceId,
      status: { $in: sourcesOf(status, ['needs_review']) },
    }).lean<StoredPublication>();
    if (!current) return null;

    return Publication.findOneAndUpdate(
      { _id: current._id, workspace: workspaceId, status: 'needs_review', operationId: current.operationId },
      outcome === 'published'
        ? { $set: { status, publishedAt: current.submittedAt ?? new Date() }, $unset: { error: 1 } }
        : {
            $set: {
              status,
              error: { code: 'NOT_PUBLISHED', message: 'You confirmed that this post was not published.' },
            },
          },
      { returnDocument: 'after' }
    ).lean<StoredPublication>();
  },

  async finishAttempt(
    claim: ClaimedPublication,
    outcome: AttemptOutcome,
    details: Partial<Pick<IPublicationAttempt, 'errorCode' | 'httpStatus' | 'providerCode' | 'platformPostId'>> = {}
  ): Promise<void> {
    await PublicationAttempt.updateOne(
      { operationId: claim.operationId, number: claim.attempts },
      { $set: { outcome, finishedAt: new Date(), ...details } }
    );
  },

  /**
   * Bring a post's status in line with its publications. Two platforms can finish at
   * the same moment, so it reads again after writing until the two agree.
   */
  async syncContentStatus(contentId: Types.ObjectId, workspaceId: Types.ObjectId): Promise<void> {
    let written: string | undefined;
    for (let round = 0; round < 5; round += 1) {
      const publications = await Publication.find({ content: contentId, workspace: workspaceId })
        .select('status')
        .lean();
      if (publications.length === 0) return;
      const status = contentStatusFrom(publications.map((publication) => publication.status));
      if (status === written) return;
      await Content.updateOne({ _id: contentId, workspace: workspaceId }, { $set: { status } });
      written = status;
    }
  },
};
