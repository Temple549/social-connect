import { Types } from 'mongoose';
import { Content, IContent } from '../models/Content';
import { SocialAccount } from '../models/SocialAccount';
import { PublicationService } from './PublicationService';
import { NotFoundError, ConflictError, ValidationError } from '../errors';
import { scheduleContentPublication } from '../queues/scheduled-publishing.queue';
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

  content.caption = newCaption.trim() || undefined;
  await content.save();

  return content;
}

export async function scheduleContent(
  contentId: string,
  workspaceId: string,
  scheduledAt: string | Date,
  targets: ScheduleTarget[]
): Promise<IContent> {
  const content = await Content.findOne({
    _id: contentId,
    workspace: workspaceId,
  }).exec();

  if (!content) {
    throw new NotFoundError('Content not found in this workspace.', 'Content');
  }

  if (content.status !== 'draft') {
    throw new ConflictError('Content must be a draft before scheduling.');
  }

  if (targets.length < 1 || targets.length > 2) {
    throw new ValidationError('At least one and at most two publication targets are required.');
  }

  const uniquePlatforms = new Set(targets.map((target) => target.platform));
  if (uniquePlatforms.size !== targets.length) {
    throw new ValidationError('Only one target per platform is allowed.');
  }

  const accounts = await SocialAccount.find({
    _id: { $in: targets.map((target) => target.socialAccountId) },
    workspace: new Types.ObjectId(workspaceId),
    status: 'connected',
  }).lean();

  for (const target of targets) {
    const account = accounts.find((candidate) => candidate._id.equals(target.socialAccountId));
    if (!account || account.platform !== target.platform) {
      throw new ValidationError('Every publication target must be a connected account in this workspace.');
    }
  }

  const publishNow = scheduledAt === 'now';
  const parsedDate = publishNow ? new Date() : new Date(scheduledAt);

  if (Number.isNaN(parsedDate.getTime())) {
    throw new ValidationError('Scheduled time must be a valid ISO 8601 date.');
  }

  if (!publishNow && parsedDate.getTime() <= Date.now()) {
    throw new ValidationError('Scheduled time must be in the future.');
  }

  for (const target of targets) {
    await PublicationService.createPublication({
      workspace: new Types.ObjectId(workspaceId),
      content: content._id,
      socialAccount: target.socialAccountId,
      platform: target.platform,
    });
  }

  content.status = 'scheduled';
  content.scheduledAt = parsedDate;
  await content.save();

  // Schedule the publishing job in BullMQ
  await scheduleContentPublication({
    contentId: content._id.toString(),
    workspaceId,
    scheduledFor: parsedDate,
  });

  return content;
}
