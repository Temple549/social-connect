import { Types } from 'mongoose';
import { IContent, Content } from '../models/Content';

const DEFAULT_DUE_CONTENT_LIMIT = 50;
const MAX_DUE_CONTENT_LIMIT = 100;
const DEFAULT_CLAIM_STALE_AFTER_MS = 10 * 60 * 1000;

export async function getDueScheduledContent(options: {
  now?: Date;
  limit?: number;
} = {}): Promise<IContent[]> {
  const now = options.now ?? new Date();
  const limit = options.limit ?? DEFAULT_DUE_CONTENT_LIMIT;

  if (Number.isNaN(now.getTime())) {
    throw Object.assign(new Error('A valid query time is required.'), { status: 400 });
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_DUE_CONTENT_LIMIT) {
    throw Object.assign(new Error('Due content limit must be an integer from 1 to 100.'), { status: 400 });
  }

  return Content.find({
    status: 'scheduled',
    scheduledAt: { $lte: now },
  })
    .sort({ scheduledAt: 1, _id: 1 })
    .limit(limit)
    .lean();
}

export async function claimScheduledContent(options: {
  contentId: Types.ObjectId;
  workerId: string;
  now?: Date;
  staleAfterMs?: number;
}): Promise<IContent | null> {
  const now = options.now ?? new Date();
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_CLAIM_STALE_AFTER_MS;

  if (!options.workerId.trim() || Number.isNaN(now.getTime()) || !Number.isInteger(staleAfterMs) || staleAfterMs < 1) {
    throw Object.assign(new Error('Valid claim inputs are required.'), { status: 400 });
  }

  const staleBefore = new Date(now.getTime() - staleAfterMs);
  return Content.findOneAndUpdate(
    {
      _id: options.contentId,
      status: 'scheduled',
      scheduledAt: { $lte: now },
      $or: [
        { processingAt: { $exists: false } },
        { processingAt: null },
        { processingAt: { $lt: staleBefore } },
      ],
    },
    {
      $set: {
        processingAt: now,
        processingBy: options.workerId.trim(),
      },
    },
    { new: true }
  ).lean();
}

export async function releaseScheduledContentClaim(
  contentId: Types.ObjectId,
  workerId: string
): Promise<boolean> {
  if (!workerId.trim()) {
    throw Object.assign(new Error('Worker ID is required.'), { status: 400 });
  }

  const result = await Content.updateOne(
    { _id: contentId, processingBy: workerId.trim() },
    { $unset: { processingAt: 1, processingBy: 1 } }
  );

  return result.modifiedCount === 1;
}
