import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { SocialAccount } from '../models/SocialAccount';
import { PublicationService } from '../services/PublicationService';
import {
  claimScheduledContent,
  getDueScheduledContent,
  releaseScheduledContentClaim,
} from '../services/scheduling.service';
import { scheduleContent } from '../services/content.service';
import { closeAllQueues } from '../queues/queue-factory';
import { closeRedisConnection } from '../config/redis';

// These services enqueue jobs; an open Redis connection would stop the test process exiting.
after(async () => {
  await closeAllQueues();
  await closeRedisConnection();
});

const originalContentFind = Content.find;
const originalContentFindOne = Content.findOne;
const originalContentFindOneAndUpdate = Content.findOneAndUpdate;
const originalContentUpdateOne = Content.updateOne;
const originalSocialAccountFind = SocialAccount.find;
const originalCreatePublication = PublicationService.createPublication;

afterEach(() => {
  Content.find = originalContentFind;
  Content.findOne = originalContentFindOne;
  Content.findOneAndUpdate = originalContentFindOneAndUpdate;
  Content.updateOne = originalContentUpdateOne;
  SocialAccount.find = originalSocialAccountFind;
  PublicationService.createPublication = originalCreatePublication;
});

test('queries only due scheduled content with a bounded oldest-first batch', async () => {
  let query: unknown;
  let sort: unknown;
  let limit: unknown;
  (Content as any).find = (requestedQuery: unknown) => {
    query = requestedQuery;
    return {
      sort(requestedSort: unknown) {
        sort = requestedSort;
        return {
          limit(requestedLimit: number) {
            limit = requestedLimit;
            return { lean: async () => [] };
          },
        };
      },
    };
  };

  const now = new Date('2026-09-22T12:00:00.000Z');
  await getDueScheduledContent({ now, limit: 25 });

  assert.deepEqual(query, {
    status: 'scheduled',
    scheduledAt: { $lte: now },
  });
  assert.deepEqual(sort, { scheduledAt: 1, _id: 1 });
  assert.equal(limit, 25);
});

test('rejects invalid or unbounded due-content limits', async () => {
  await assert.rejects(
    getDueScheduledContent({ limit: 0 }),
    (error: { status?: number }) => error.status === 400
  );
  await assert.rejects(
    getDueScheduledContent({ limit: 101 }),
    (error: { status?: number }) => error.status === 400
  );
  await assert.rejects(
    getDueScheduledContent({ now: new Date('invalid') }),
    (error: { status?: number }) => error.status === 400
  );
});

test('atomically claims only due unclaimed or stale content for the worker', async () => {
  let query: unknown;
  let update: unknown;
  let options: unknown;
  const now = new Date('2026-09-22T12:00:00.000Z');
  const contentId = new Types.ObjectId();

  (Content as any).findOneAndUpdate = (
    requestedQuery: unknown,
    requestedUpdate: unknown,
    requestedOptions: unknown
  ) => {
    query = requestedQuery;
    update = requestedUpdate;
    options = requestedOptions;
    return { lean: async () => ({ _id: contentId }) };
  };

  const result = await claimScheduledContent({
    contentId,
    workerId: 'worker-a',
    now,
    staleAfterMs: 60_000,
  });

  assert.equal((result as { _id?: Types.ObjectId } | null)?._id, contentId);
  assert.deepEqual(query, {
    _id: contentId,
    status: 'scheduled',
    scheduledAt: { $lte: now },
    $or: [
      { processingAt: { $exists: false } },
      { processingAt: null },
      { processingAt: { $lt: new Date('2026-09-22T11:59:00.000Z') } },
    ],
  });
  assert.deepEqual(update, {
    $set: { processingAt: now, processingBy: 'worker-a' },
  });
  assert.deepEqual(options, { new: true });
});

test('allows a worker to recover a claim older than the stale threshold', async () => {
  let query: any;
  const now = new Date('2026-09-22T12:00:00.000Z');
  const contentId = new Types.ObjectId();

  (Content as any).findOneAndUpdate = (requestedQuery: unknown) => {
    query = requestedQuery;
    return { lean: async () => ({ _id: contentId }) };
  };

  await claimScheduledContent({
    contentId,
    workerId: 'worker-b',
    now,
    staleAfterMs: 5 * 60 * 1000,
  });

  assert.deepEqual(query.$or, [
    { processingAt: { $exists: false } },
    { processingAt: null },
    { processingAt: { $lt: new Date('2026-09-22T11:55:00.000Z') } },
  ]);
});

test('releases a claim only when the same worker owns it', async () => {
  let query: unknown;
  let update: unknown;
  const contentId = new Types.ObjectId();
  (Content as any).updateOne = async (requestedQuery: unknown, requestedUpdate: unknown) => {
    query = requestedQuery;
    update = requestedUpdate;
    return { modifiedCount: 1 };
  };

  const released = await releaseScheduledContentClaim(contentId, 'worker-a');

  assert.equal(released, true);
  assert.deepEqual(query, {
    _id: contentId,
    processingBy: 'worker-a',
  });
  assert.deepEqual(update, { $unset: { processingAt: 1, processingBy: 1 } });
});

test('schedules content only for connected workspace targets and creates publications', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const facebookAccountId = new Types.ObjectId();
  const instagramAccountId = new Types.ObjectId();
  const created: unknown[] = [];
  const content = {
    _id: contentId,
    workspace: workspaceId,
    status: 'draft',
    save: async () => undefined,
  } as any;

  (Content as any).findOne = () => ({ exec: async () => content });
  (SocialAccount as any).find = () => ({
    lean: async () => [
      { _id: facebookAccountId, platform: 'facebook' },
      { _id: instagramAccountId, platform: 'instagram' },
    ],
  });
  (PublicationService as any).createPublication = async (input: unknown) => {
    created.push(input);
    return { status: 'pending' };
  };

  await scheduleContent(
    contentId.toHexString(),
    workspaceId.toHexString(),
    '2099-09-22T12:00:00.000Z',
    [
      { platform: 'facebook', socialAccountId: facebookAccountId },
      { platform: 'instagram', socialAccountId: instagramAccountId },
    ]
  );

  assert.equal(created.length, 2);
  assert.equal(content.status, 'scheduled');
});

test('rejects a target account outside the authenticated workspace', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  const content = {
    _id: contentId,
    workspace: workspaceId,
    status: 'draft',
  } as any;

  (Content as any).findOne = () => ({ exec: async () => content });
  (SocialAccount as any).find = () => ({ lean: async () => [] });

  await assert.rejects(
    scheduleContent(
      contentId.toHexString(),
      workspaceId.toHexString(),
      '2099-09-22T12:00:00.000Z',
      [{ platform: 'facebook', socialAccountId: accountId }]
    ),
    (error: { status?: number }) => error.status === 400
  );
});
