import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { PublicationPlatformMismatchError, PublicationService } from '../services/PublicationService';

const workspaceId = new Types.ObjectId();
const otherWorkspaceId = new Types.ObjectId();
const contentId = new Types.ObjectId();
const accountId = new Types.ObjectId();
const originalContentFindOne = Content.findOne;
const originalSocialAccountFindOne = SocialAccount.findOne;
const originalPublicationFindOneAndUpdate = Publication.findOneAndUpdate;
const originalPublicationFind = Publication.find;

afterEach(() => {
  Content.findOne = originalContentFindOne;
  SocialAccount.findOne = originalSocialAccountFindOne;
  Publication.findOneAndUpdate = originalPublicationFindOneAndUpdate;
  Publication.find = originalPublicationFind;
});

function mockLeanFindOne<T>(value: T) {
  return { lean: async () => value } as any;
}

test('creates one pending publication with workspace relationship checks', async () => {
  let contentQuery: unknown;
  let accountQuery: unknown;
  let publicationQuery: unknown;
  let publicationUpdate: unknown;

  (Content as any).findOne = (query: unknown) => {
    contentQuery = query;
    return mockLeanFindOne({ _id: contentId, workspace: workspaceId });
  };
  (SocialAccount as any).findOne = (query: unknown) => {
    accountQuery = query;
    return mockLeanFindOne({ _id: accountId, workspace: workspaceId, platform: 'facebook' });
  };
  (Publication as any).findOneAndUpdate = async (
    query: unknown,
    update: unknown
  ) => {
    publicationQuery = query;
    publicationUpdate = update;
    return {
      workspace: workspaceId,
      content: contentId,
      socialAccount: accountId,
      platform: 'facebook',
      status: 'pending',
    };
  };

  const result = await PublicationService.createPublication({
    workspace: workspaceId,
    content: contentId,
    socialAccount: accountId,
    platform: 'facebook',
  });

  assert.deepEqual(contentQuery, { _id: contentId, workspace: workspaceId });
  assert.deepEqual(accountQuery, { _id: accountId, workspace: workspaceId });
  assert.deepEqual(publicationQuery, {
    workspace: workspaceId,
    content: contentId,
    platform: 'facebook',
  });
  assert.deepEqual(publicationUpdate, {
    $setOnInsert: {
      workspace: workspaceId,
      content: contentId,
      socialAccount: accountId,
      platform: 'facebook',
      status: 'pending',
    },
  });
  assert.equal(result.status, 'pending');
});

test('rejects content from another workspace before account lookup', async () => {
  let accountLookupCalled = false;
  (Content as any).findOne = () => mockLeanFindOne(null);
  (SocialAccount as any).findOne = () => {
    accountLookupCalled = true;
    return mockLeanFindOne(null);
  };

  await assert.rejects(
    PublicationService.createPublication({
      workspace: otherWorkspaceId,
      content: contentId,
      socialAccount: accountId,
      platform: 'facebook',
    }),
    (error: { status?: number }) => error.status === 404
  );
  assert.equal(accountLookupCalled, false);
});

test('rejects a social account from another workspace', async () => {
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId });
  (SocialAccount as any).findOne = () => mockLeanFindOne(null);

  await assert.rejects(
    PublicationService.createPublication({
      workspace: workspaceId,
      content: contentId,
      socialAccount: accountId,
      platform: 'facebook',
    }),
    (error: { status?: number }) => error.status === 404
  );
});

test('rejects platform mismatch before publication persistence', async () => {
  let publicationWriteCalled = false;
  (Content as any).findOne = () => mockLeanFindOne({ _id: contentId, workspace: workspaceId });
  (SocialAccount as any).findOne = () => mockLeanFindOne({
    _id: accountId,
    workspace: workspaceId,
    platform: 'instagram',
  });
  (Publication as any).findOneAndUpdate = async () => {
    publicationWriteCalled = true;
    return null;
  };

  await assert.rejects(
    PublicationService.createPublication({
      workspace: workspaceId,
      content: contentId,
      socialAccount: accountId,
      platform: 'facebook',
    }),
    (error: unknown) => error instanceof PublicationPlatformMismatchError
  );
  assert.equal(publicationWriteCalled, false);
});

test('allows tenant-scoped publishing transitions and sanitizes failure details', async () => {
  const updates: unknown[] = [];
  (Publication as any).findOneAndUpdate = async (query: unknown, update: unknown) => {
    updates.push({ query, update });
    return { status: (update as any).$set.status };
  };

  await PublicationService.startPublishing(contentId, workspaceId);
  await PublicationService.markPublished(contentId, workspaceId, '  post-1  ');
  await PublicationService.markFailed(contentId, workspaceId, '  provider failed  ', '  E_PROVIDER  ');

  assert.equal(updates.length, 3);
  assert.deepEqual((updates[0] as any).query._id, contentId);
  assert.deepEqual((updates[0] as any).query.workspace, workspaceId);
  assert.deepEqual((updates[0] as any).query.$or[0], { status: 'pending' });
  assert.deepEqual((updates[0] as any).query.$or[1].attempts, { $lt: 3 });
  assert.equal((updates[0] as any).query.$or[1].status, 'failed');
  assert.ok(Array.isArray((updates[0] as any).query.$or[1].$or));
  assert.deepEqual((updates[0] as any).update, {
    $set: { status: 'publishing', lastAttemptAt: (updates[0] as any).update.$set.lastAttemptAt },
    $inc: { attempts: 1 },
    $unset: { error: 1, nextAttemptAt: 1 },
  });
  assert.deepEqual((updates[1] as any).update.$set, {
    status: 'published',
    platformPostId: 'post-1',
    publishedAt: (updates[1] as any).update.$set.publishedAt,
  });
  assert.deepEqual((updates[2] as any).update.$set.error, {
    message: 'provider failed',
    code: 'E_PROVIDER',
  });
});

test('loads pending and due retryable publications for one workspace and content', async () => {
  let query: unknown;
  let sort: unknown;
  const now = new Date('2026-09-22T12:00:00.000Z');
  (Publication as any).find = (requestedQuery: unknown) => {
    query = requestedQuery;
    return {
      sort(requestedSort: unknown) {
        sort = requestedSort;
        return { lean: async () => [] };
      },
    };
  };

  await PublicationService.getPendingPublications(workspaceId, contentId, now);

  assert.deepEqual(query, {
    workspace: workspaceId,
    content: contentId,
    $or: [
      { status: 'pending' },
      {
        status: 'failed',
        attempts: { $lt: 3 },
        $or: [
          { nextAttemptAt: { $exists: false } },
          { nextAttemptAt: null },
          { nextAttemptAt: { $lte: now } },
        ],
      },
    ],
  });
  assert.deepEqual(sort, { platform: 1 });
});

test('rejects terminal or cross-workspace publication transitions', async () => {
  (Publication as any).findOneAndUpdate = async () => null;

  await assert.rejects(
    PublicationService.startPublishing(contentId, otherWorkspaceId),
    (error: { status?: number }) => error.status === 409
  );
  await assert.rejects(
    PublicationService.markPublished(contentId, workspaceId, ''),
    (error: { status?: number }) => error.status === 400
  );
  await assert.rejects(
    PublicationService.markFailed(contentId, workspaceId, ''),
    (error: { status?: number }) => error.status === 400
  );
});
