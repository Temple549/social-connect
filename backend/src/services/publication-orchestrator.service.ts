import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { IPublication } from '../models/Publication';
import {
  MAX_PUBLICATION_ATTEMPTS,
  PublicationService,
  RETRY_DELAYS_MS,
} from './PublicationService';
import { publishFacebookContent } from './facebook.service';
import { publishInstagramContent } from './instagram.service';
import { scheduleCommentsForNewPublication } from '../queues/comment-sync.queue';
import { scheduleFacebookInsightsSync, scheduleInstagramInsightsSync } from '../queues/analytics-sync.queue';

export interface PublicationTarget {
  platform: 'facebook' | 'instagram';
  socialAccountId: Types.ObjectId;
}

export interface PublicationExecutionResult {
  platform: PublicationTarget['platform'];
  status: 'published' | 'failed';
  publicationId?: string;
  platformPostId?: string;
  error?: {
    message: string;
    code?: string;
  };
}

function getSafeError(error: unknown): { message: string; code?: string; retryable: boolean } {
  if (typeof error === 'object' && error !== null) {
    const candidate = error as { status?: unknown; code?: unknown };
    const code = typeof candidate.code === 'string' && /^[A-Z0-9:_-]{1,100}$/.test(candidate.code)
      ? candidate.code
      : undefined;

    if (candidate.status === 400) {
      return code
        ? { message: 'Provider rejected the publication.', code, retryable: false }
        : { message: 'Provider rejected the publication.', retryable: false };
    }

    const status = typeof candidate.status === 'number' ? candidate.status : 0;
    if (status >= 500 || status === 0) {
      return {
        message: 'Publication outcome could not be confirmed.',
        code: 'PROVIDER_OUTCOME_UNKNOWN',
        retryable: false,
      };
    }

    const retryable = status === 408 || status === 429;
    return code
      ? { message: 'Publication failed.', code, retryable }
      : { message: 'Publication failed.', retryable };
  }

  return { message: 'Publication failed.', retryable: false };
}

export async function publishContentToPlatforms(input: {
  workspaceId: Types.ObjectId;
  contentId: Types.ObjectId;
  targets: PublicationTarget[];
}): Promise<PublicationExecutionResult[]> {
  return Promise.all(input.targets.map(async (target) => {
    let publicationId: Types.ObjectId | undefined;
    let startedPublication: IPublication | undefined;

    try {
      const publication = await PublicationService.createPublication({
        workspace: input.workspaceId,
        content: input.contentId,
        socialAccount: target.socialAccountId,
        platform: target.platform,
      });
      publicationId = (publication as IPublication & { _id: Types.ObjectId })._id;
      startedPublication = await PublicationService.startPublishing(publicationId, input.workspaceId);

      const providerResult = target.platform === 'facebook'
        ? await publishFacebookContent({
          workspaceId: input.workspaceId,
          contentId: input.contentId,
          socialAccountId: target.socialAccountId,
        })
        : await publishInstagramContent({
          workspaceId: input.workspaceId,
          contentId: input.contentId,
          socialAccountId: target.socialAccountId,
        });

      const published = await PublicationService.markPublished(
        publicationId,
        input.workspaceId,
        providerResult.platformPostId
      );

      // Schedule initial comment and analytics sync for the published content
      // Schedule comment sync (starts after 5 minutes, then every 15 minutes)
      await scheduleCommentsForNewPublication({
        contentId: input.contentId.toString(),
        workspaceId: input.workspaceId.toString(),
        platform: target.platform,
      });

      // Schedule analytics sync (starts after 1 hour to let metrics accumulate)
      const analyticsDelay = 60 * 60 * 1000; // 1 hour
      if (target.platform === 'facebook') {
        await scheduleFacebookInsightsSync({
          contentId: input.contentId.toString(),
          workspaceId: input.workspaceId.toString(),
          delay: analyticsDelay,
        });
      } else {
        await scheduleInstagramInsightsSync({
          contentId: input.contentId.toString(),
          workspaceId: input.workspaceId.toString(),
          delay: analyticsDelay,
        });
      }

      return {
        platform: target.platform,
        status: 'published' as const,
        publicationId: (published as IPublication & { _id: Types.ObjectId })._id.toString(),
        platformPostId: providerResult.platformPostId,
      };
    } catch (error) {
      const safeError = getSafeError(error);
      if (publicationId) {
        try {
          const attempts = (startedPublication as (IPublication & { attempts?: number }) | undefined)?.attempts ?? 1;
          const retryAt = safeError.retryable && attempts < MAX_PUBLICATION_ATTEMPTS
            ? new Date(Date.now() + RETRY_DELAYS_MS[attempts - 1])
            : undefined;
          await PublicationService.markFailed(
            publicationId,
            input.workspaceId,
            safeError.message,
            safeError.code,
            retryAt
          );
        } catch {
        }
      }

      return {
        platform: target.platform,
        status: 'failed' as const,
        publicationId: publicationId?.toString(),
        error: {
          message: safeError.message,
          ...(safeError.code ? { code: safeError.code } : {}),
        },
      };
    }
  }));
}

export async function publishScheduledContent(content: {
  _id: Types.ObjectId;
  workspace: Types.ObjectId;
}): Promise<PublicationExecutionResult[]> {
  const pendingPublications = await PublicationService.getPendingPublications(content.workspace, content._id);
  const results = await publishContentToPlatforms({
    workspaceId: content.workspace,
    contentId: content._id,
    targets: pendingPublications.map((publication) => ({
      platform: publication.platform,
      socialAccountId: publication.socialAccount,
    })),
  });

  if (results.length > 0 && results.every((result) => result.status === 'published')) {
    await Content.updateOne(
      { _id: content._id, workspace: content.workspace, status: 'scheduled' },
      { $set: { status: 'published' } }
    );
  }

  return results;
}
