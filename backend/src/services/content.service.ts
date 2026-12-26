import mongoose, { ClientSession, Types } from 'mongoose';
import { log } from '../config/logger';
import { publishingConfig } from '../config/publishing';
import { checkPost, isPublishable, type Platform, type PublicationStatus } from '../contracts';
import { NotFoundError, ConflictError, ValidationError } from '../errors';
import { Content, IContent } from '../models/Content';
import { IMedia, Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { PublicationAttempt } from '../models/PublicationAttempt';
import { SocialAccount } from '../models/SocialAccount';
import { QUEUE_NAMES } from '../queues/queue-names';
import { ensurePublicationJob, removePublicationJob } from '../queues/scheduled-publishing.queue';
import { enforceWorkspaceRateLimit, recordJobCreation } from '../queues/workspace-rate-limiter';
import { deleteMediaAsset } from './cloudinary.service';
import { PublicationService, StoredPublication } from './PublicationService';
import { filesOf } from './media.service';
import { toCheckedPost } from './publishing/provider';
import { assertEditable, contentStatusFrom } from './publishing/state';
import { within } from '../utils/within';
import { describePage, Page, PageRequest } from '../utils/pagination';

export interface CreateContentInput {
  caption?: string;
}

export interface ContentContext {
  workspaceId: string;
  userId: string;
}

export interface ScheduleTarget {
  platform: 'facebook' | 'instagram';
  socialAccountId: Types.ObjectId;
  asReel: boolean;
}

export async function getContentsByWorkspace(
  workspaceId: Types.ObjectId,
  pageRequest: PageRequest,
  status?: IContent['status']
): Promise<Page<IContent>> {
  const filter = { workspace: workspaceId, ...(status ? { status } : {}) };
  const [items, total] = await Promise.all([
    Content.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((pageRequest.page - 1) * pageRequest.limit)
      .limit(pageRequest.limit),
    Content.countDocuments(filter),
  ]);
  return { items, pagination: describePage(pageRequest, total) };
}

export async function createContent(
  input: CreateContentInput,
  context: ContentContext
): Promise<IContent> {
  return Content.create({
    workspace: context.workspaceId,
    createdBy: context.userId,
    caption: input.caption?.trim() || undefined,
  });
}

export async function getContentById(
  contentId: string,
  workspaceId: string
): Promise<IContent | null> {
  const content = await Content.findOne({
    _id: contentId,
    workspace: workspaceId,
  }).exec();

  if (!content) {
    return null;
  }

  return content;
}

export async function updateContentCaption(
  contentId: string,
  workspaceId: string,
  newCaption?: string
): Promise<IContent | null> {
  const content = await Content.findOne({
    _id: contentId,
    workspace: workspaceId,
  }).exec();

  if (!content) {
    return null;
  }

  if (newCaption === undefined) {
    return content;
  }

  assertEditable(content.status);
  const caption = newCaption.trim();
  // The status is part of the filter, so a post scheduled a moment ago is not changed
  const updated = await Content.findOneAndUpdate(
    { _id: contentId, workspace: workspaceId, status: content.status },
    caption ? { $set: { caption } } : { $unset: { caption: 1 } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new ConflictError('This post changed. Reload it and try again.');

  return updated;
}

const PLATFORM_NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' };

/** Why a publication cannot be scheduled again right now, or undefined if it can. */
function schedulingObstacle(publication: StoredPublication): string | undefined {
  const name = PLATFORM_NAMES[publication.platform];
  switch (publication.status) {
    case 'published':
      return `This post is already published to ${name}.`;
    case 'publishing':
      return `This post is being published to ${name}. Wait for the result.`;
    case 'needs_review':
      return `First confirm whether this post was published to ${name}.`;
    case 'queued':
      // Waiting for a retry is fine; being about to start for the first time is not.
      return publication.attempts === 0 ? `This post is about to be published to ${name}.` : undefined;
    default:
      return undefined;
  }
}

/** Refuse a post that one of the chosen platforms cannot take, with every reason. */
function assertPublishable(
  caption: string | undefined,
  media: IMedia[],
  targets: ReadonlyArray<Pick<ScheduleTarget, 'platform' | 'asReel'>>
): void {
  const post = toCheckedPost(caption, media);
  const issues = targets.flatMap(({ platform, asReel }) => checkPost(platform, post, asReel));
  if (isPublishable(issues)) return;
  const reasons = issues.filter(({ severity }) => severity === 'stop').map(({ message }) => message);
  throw new ValidationError(reasons.join(' '), { issues });
}

/** A target whose account was checked, with Meta's ID of that account. */
type CheckedTarget = ScheduleTarget & { platformAccountId: string };

/** The connected accounts of these targets, or undefined if one is missing. */
async function connectedTargets(
  targets: ScheduleTarget[],
  workspace: Types.ObjectId,
  session?: ClientSession
): Promise<CheckedTarget[] | undefined> {
  const accounts = await SocialAccount.find({
    _id: { $in: targets.map((target) => target.socialAccountId) },
    workspace,
    status: 'connected',
  })
    .session(session ?? null)
    .lean();
  const checked = targets.flatMap((target) => {
    const account = accounts.find((candidate) => candidate._id.equals(target.socialAccountId));
    return account?.platform === target.platform
      ? [{ ...target, platformAccountId: account.platformAccountId }]
      : [];
  });
  return checked.length === targets.length ? checked : undefined;
}

function futureTime(scheduledAt: string): Date {
  const time = new Date(scheduledAt);
  if (!(time.getTime() > Date.now())) {
    throw new ValidationError('Scheduled time must be in the future.');
  }
  return time;
}

/** Schedule a draft, change the time of a scheduled post, or try a failed one again. */
export async function scheduleContent(
  contentId: string,
  workspaceId: string,
  scheduledAt: string,
  targets: ScheduleTarget[]
): Promise<IContent> {
  if (new Set(targets.map((target) => target.platform)).size !== targets.length) {
    throw new ValidationError('Only one target per platform is allowed.');
  }
  const checked = await connectedTargets(targets, new Types.ObjectId(workspaceId));
  if (!checked) {
    throw new ValidationError('Every publication target must be a connected account in this workspace.');
  }
  const immediate = scheduledAt === 'now';
  return startOperations(contentId, workspaceId, {
    dueAt: immediate ? new Date() : futureTime(scheduledAt),
    immediate,
    chooseTargets: async () => checked,
  });
}

/**
 * Move a waiting post, keeping its accounts. Unlike scheduling, this never starts a post that
 * is not waiting at `expectedAt`: a page left open could otherwise revive a cancelled one.
 */
export async function moveContent(
  contentId: string,
  workspaceId: string,
  scheduledAt: string,
  expectedAt: string
): Promise<IContent> {
  const from = new Date(expectedAt);
  const dueAt = futureTime(scheduledAt);
  const content = await startOperations(contentId, workspaceId, {
    dueAt,
    immediate: false,
    chooseTargets: async (publications, session) => {
      const waiting = publications.filter(({ status }) => status === 'pending');
      if (
        waiting.length === 0 ||
        waiting.some((publication) => publication.dueAt?.getTime() !== from.getTime()) ||
        // Moving only the rest would drop a platform that is waiting for a retry
        publications.some(({ status }) => status === 'queued' || status === 'publishing')
      ) {
        throw new ConflictError('This post has changed or already started, so it was not moved.');
      }
      const checked = await connectedTargets(
        waiting.map(({ platform, socialAccount, asReel = false }) => ({ platform, socialAccountId: socialAccount, asReel })),
        new Types.ObjectId(workspaceId),
        session
      );
      if (!checked) {
        throw new ConflictError(
          'An account of this post is no longer connected. Cancel the schedule, then schedule it again.'
        );
      }
      return checked;
    },
  });
  log.info('A scheduled post was moved', {
    contentId,
    workspaceId,
    from: from.toISOString(),
    to: dueAt.toISOString(),
  });
  return content;
}

/**
 * Give a post new operations, one for each chosen platform.
 * MongoDB is updated in one transaction, so a worker sees all of it or none of it.
 */
async function startOperations(
  contentId: string,
  workspaceId: string,
  options: {
    dueAt: Date;
    immediate: boolean;
    /** Runs inside the transaction, with what is stored at that moment. */
    chooseTargets: (publications: StoredPublication[], session: ClientSession) => Promise<CheckedTarget[]>;
  }
): Promise<IContent> {
  const workspace = new Types.ObjectId(workspaceId);
  const { dueAt, immediate } = options;

  // Before anything is saved, so a refused request changes nothing
  const queueAnswers = await within(
    publishingConfig.queueTimeoutMs,
    enforceWorkspaceRateLimit(workspaceId, QUEUE_NAMES.SCHEDULED_PUBLISHING),
    'Redis'
  ).then(
    () => true,
    (error: unknown) => {
      if ((error as { status?: unknown }).status === 429) throw error;
      return false;
    }
  );

  let content!: IContent;
  let started: StoredPublication[] = [];
  let replaced: StoredPublication[] = [];
  try {
    await mongoose.connection.transaction(async (session) => {
      started = [];
      const found = await Content.findOne({ _id: contentId, workspace }).session(session);
      if (!found) {
        throw new NotFoundError('Content not found in this workspace.', 'Content');
      }
      const existing = await Publication.find({ content: found._id, workspace })
        .session(session)
        .lean<StoredPublication[]>();
      replaced = existing;
      const targets = await options.chooseTargets(existing, session);

      const currentFor = (platform: Platform) => existing.find((publication) => publication.platform === platform);
      for (const { platform } of targets) {
        const current = currentFor(platform);
        const obstacle = current && schedulingObstacle(current);
        if (obstacle) throw new ConflictError(obstacle);
      }
      assertPublishable(
        found.caption,
        await Media.find({ content: found._id, workspace }).session(session).lean<IMedia[]>(),
        targets
      );

      for (const target of targets) {
        const publication = await PublicationService.startOperation(
          {
            workspace,
            content: found._id,
            socialAccount: target.socialAccountId,
            platformAccountId: target.platformAccountId,
            platform: target.platform,
            asReel: target.asReel,
            dueAt,
            immediate,
          },
          currentFor(target.platform),
          session
        );
        if (!publication) throw new ConflictError('This post changed. Reload it and try again.');
        started.push(publication);
      }

      // A platform the user left out no longer waits. Finished and failed ones keep their result.
      await Publication.deleteMany(
        {
          content: found._id,
          workspace,
          platform: { $nin: targets.map((target) => target.platform) },
          status: { $in: ['pending', 'queued'] },
        },
        { session }
      );

      const statuses = await Publication.find({ content: found._id, workspace })
        .session(session)
        .select('status')
        .lean();
      found.status = contentStatusFrom(statuses.map((publication) => publication.status));
      found.scheduledAt = dueAt;
      await found.save({ session });
      content = found;
    });
  } catch (error) {
    if ((error as { code?: unknown }).code === 11000) {
      throw new ConflictError('This post is already being scheduled.');
    }
    throw error;
  }

  // The schedule is now safe in MongoDB. If Redis is unavailable, recovery adds the jobs.
  const updateQueue = async () => {
    for (const publication of started) {
      await ensurePublicationJob(publication);
      await recordJobCreation(workspaceId, QUEUE_NAMES.SCHEDULED_PUBLISHING, publication.operationId!);
    }
    for (const publication of replaced) {
      await removePublicationJob(publication);
    }
  };
  try {
    if (!queueAnswers) throw new Error('Redis is not available.');
    await within(publishingConfig.queueTimeoutMs, updateQueue(), 'Redis');
  } catch (error) {
    log.warn('A post was scheduled but its job could not be queued yet', {
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }

  return content;
}

/**
 * Cancel everything that has not been sent. A worker claiming one of the publications at
 * the same moment conflicts with this transaction, so it is either sent or cancelled.
 */
export async function unscheduleContent(contentId: string, workspaceId: string): Promise<IContent> {
  const workspace = new Types.ObjectId(workspaceId);
  let content!: IContent;
  let cancelled: StoredPublication[] = [];

  await mongoose.connection.transaction(async (session) => {
    const found = await Content.findOne({ _id: contentId, workspace }).session(session);
    if (!found) {
      throw new NotFoundError('Content not found in this workspace.', 'Content');
    }
    const publications = await Publication.find({ content: found._id, workspace })
      .session(session)
      .lean<StoredPublication[]>();
    cancelled = publications.filter(({ status }) => status === 'pending' || status === 'queued');
    if (cancelled.length === 0) {
      throw new ConflictError('Nothing is left to cancel. The post may already be publishing.');
    }

    const ids = cancelled.map(({ _id }) => _id);
    await Publication.deleteMany({ _id: { $in: ids }, workspace }, { session });
    await PublicationAttempt.deleteMany({ publication: { $in: ids }, workspace }, { session });

    const kept = publications.filter((publication) => !cancelled.includes(publication));
    found.status = contentStatusFrom(kept.map(({ status }) => status));
    if (kept.length === 0) found.scheduledAt = undefined;
    await found.save({ session });
    content = found;
  });

  // A job that stays behind finds no publication and does nothing.
  const jobs = await Promise.allSettled(
    cancelled.map((publication) =>
      within(publishingConfig.queueTimeoutMs, removePublicationJob(publication), 'Redis')
    )
  );
  if (jobs.some(({ status }) => status === 'rejected')) {
    log.warn('A cancelled post left a job behind', { contentId, workspaceId });
  }
  return content;
}

const DELETION_OBSTACLES: Partial<Record<PublicationStatus, string>> = {
  publishing: 'This post is being published. Wait for the result before deleting it.',
  needs_review: 'First confirm whether this post was published.',
  published:
    'This post is already on Facebook or Instagram, and deleting it here would not remove it there.',
};

/** Delete a post that is not public, with its media, publications and jobs. */
export async function deleteContent(contentId: string, workspaceId: string): Promise<void> {
  const workspace = new Types.ObjectId(workspaceId);
  let publications: StoredPublication[] = [];
  let files: ReturnType<typeof filesOf> = [];

  await mongoose.connection.transaction(async (session) => {
    const content = await Content.findOne({ _id: contentId, workspace }).session(session);
    if (!content) {
      throw new NotFoundError('Content not found in this workspace.', 'Content');
    }
    const filter = { content: content._id, workspace };
    publications = await Publication.find(filter).session(session).lean<StoredPublication[]>();
    for (const { status } of publications) {
      const obstacle = DELETION_OBSTACLES[status];
      if (obstacle) throw new ConflictError(obstacle);
    }
    files = (await Media.find(filter).session(session).lean<IMedia[]>()).flatMap(filesOf);

    // If a worker claims one of these first, MongoDB aborts and repeats this transaction.
    await Publication.deleteMany(filter, { session });
    await PublicationAttempt.deleteMany(
      { publication: { $in: publications.map(({ _id }) => _id) }, workspace },
      { session }
    );
    await Media.deleteMany(filter, { session });
    await content.deleteOne({ session });
  });

  // The post is gone. What is left outside MongoDB is cleaned up as well as possible.
  const cleanUps = await Promise.allSettled([
    ...files.map(({ publicId, type }) => deleteMediaAsset(publicId, type)),
    ...publications.map((publication) =>
      within(publishingConfig.queueTimeoutMs, removePublicationJob(publication), 'Redis')
    ),
  ]);
  for (const [index, result] of cleanUps.entries()) {
    if (result.status === 'rejected') {
      log.error('Something was left behind after deleting a post', {
        contentId,
        workspaceId,
        mediaPublicId: files[index]?.publicId,
        error: result.reason instanceof Error ? result.reason.message : 'Unknown error',
      });
    }
  }
}
