import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { IPublication, Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';

export const MAX_PUBLICATION_ATTEMPTS = 3;
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000] as const;

export class PublicationPlatformMismatchError extends Error {
  status = 409;

  constructor(publicationPlatform: string, accountPlatform: string) {
    super(
      `Publication platform "${publicationPlatform}" does not match ` +
      `social account platform "${accountPlatform}".`
    );
    this.name = 'PublicationPlatformMismatchError';
  }
}

export interface CreatePublicationInput {
  workspace: Types.ObjectId;
  content: Types.ObjectId;
  socialAccount: Types.ObjectId;
  platform: 'facebook' | 'instagram';
}

function createPublicationError(message: string, status = 404): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function createTransitionError(message: string): Error & { status: number } {
  return Object.assign(new Error(message), { status: 409 });
}

export const PublicationService = {
  async getPendingPublications(
    workspaceId: Types.ObjectId,
    contentId: Types.ObjectId,
    now = new Date()
  ): Promise<IPublication[]> {
    return Publication.find({
      workspace: workspaceId,
      content: contentId,
      $or: [
        { status: 'pending' },
        {
          status: 'failed',
          attempts: { $lt: MAX_PUBLICATION_ATTEMPTS },
          $or: [
            { nextAttemptAt: { $exists: false } },
            { nextAttemptAt: null },
            { nextAttemptAt: { $lte: now } },
          ],
        },
      ],
    }).sort({ platform: 1 }).lean();
  },

  async createPublication(input: CreatePublicationInput): Promise<IPublication> {
    const content = await Content.findOne({
      _id: input.content,
      workspace: input.workspace,
    }).lean();

    if (!content) {
      throw createPublicationError('Content not found in this workspace.');
    }

    const account = await SocialAccount.findOne({
      _id: input.socialAccount,
      workspace: input.workspace,
    }).lean();

    if (!account) {
      throw createPublicationError('Social account not found in this workspace.');
    }

    if (account.platform !== input.platform) {
      throw new PublicationPlatformMismatchError(input.platform, account.platform);
    }

    const publication = await Publication.findOneAndUpdate(
      {
        workspace: input.workspace,
        content: input.content,
        platform: input.platform,
      },
      {
        $setOnInsert: {
          workspace: input.workspace,
          content: input.content,
          socialAccount: input.socialAccount,
          platform: input.platform,
          status: 'pending',
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    if (!publication) {
      throw new Error('Publication was not persisted.');
    }

    return publication;
  },

  async startPublishing(
    publicationId: Types.ObjectId,
    workspaceId: Types.ObjectId
  ): Promise<IPublication> {
    const publication = await Publication.findOneAndUpdate(
      {
        _id: publicationId,
        workspace: workspaceId,
        $or: [
          { status: 'pending' },
          {
            status: 'failed',
            attempts: { $lt: MAX_PUBLICATION_ATTEMPTS },
            $or: [
              { nextAttemptAt: { $exists: false } },
              { nextAttemptAt: null },
              { nextAttemptAt: { $lte: new Date() } },
            ],
          },
        ],
      },
      {
        $set: { status: 'publishing', lastAttemptAt: new Date() },
        $inc: { attempts: 1 },
        $unset: { error: 1, nextAttemptAt: 1 },
      },
      { new: true, runValidators: true }
    );

    if (!publication) {
      throw createTransitionError('Publication is not available for publishing in this workspace.');
    }

    return publication;
  },

  async markPublished(
    publicationId: Types.ObjectId,
    workspaceId: Types.ObjectId,
    platformPostId: string,
    publishedAt = new Date()
  ): Promise<IPublication> {
    if (!platformPostId.trim()) {
      throw Object.assign(new Error('Platform post ID is required.'), { status: 400 });
    }

    const publication = await Publication.findOneAndUpdate(
      { _id: publicationId, workspace: workspaceId, status: 'publishing' },
      {
        $set: {
          status: 'published',
          platformPostId: platformPostId.trim(),
          publishedAt,
        },
        $unset: { error: 1 },
      },
      { new: true, runValidators: true }
    );

    if (!publication) {
      throw createTransitionError('Publication is not currently publishing in this workspace.');
    }

    return publication;
  },

  async markFailed(
    publicationId: Types.ObjectId,
    workspaceId: Types.ObjectId,
    errorMessage: string,
    errorCode?: string,
    retryAt?: Date
  ): Promise<IPublication> {
    if (!errorMessage.trim()) {
      throw Object.assign(new Error('Publication failure message is required.'), { status: 400 });
    }

    const publication = await Publication.findOneAndUpdate(
      { _id: publicationId, workspace: workspaceId, status: 'publishing' },
      {
        $set: {
          status: 'failed',
          ...(retryAt ? { nextAttemptAt: retryAt } : {}),
          error: {
            message: errorMessage.trim().slice(0, 500),
            code: errorCode?.trim().slice(0, 100),
          },
        },
        ...(!retryAt ? { $unset: { nextAttemptAt: 1 } } : {}),
      },
      { new: true, runValidators: true }
    );

    if (!publication) {
      throw createTransitionError('Publication is not currently publishing in this workspace.');
    }

    return publication;
  },
};
