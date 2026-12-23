import assert from 'node:assert/strict';
import { after, afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import * as facebookService from '../services/facebook.service';
import { PublicationService } from '../services/PublicationService';
import { Content } from '../models/Content';
import * as instagramService from '../services/instagram.service';
import {
  publishContentToPlatforms,
  publishScheduledContent,
} from '../services/publication-orchestrator.service';
import { closeAllQueues } from '../queues/queue-factory';
import { closeRedisConnection } from '../config/redis';

// These services enqueue jobs; an open Redis connection would stop the test process exiting.
after(async () => {
  await closeAllQueues();
  await closeRedisConnection();
});

const workspaceId = new Types.ObjectId();
const contentId = new Types.ObjectId();
const facebookAccountId = new Types.ObjectId();
const instagramAccountId = new Types.ObjectId();
const originalCreate = PublicationService.createPublication;
const originalStart = PublicationService.startPublishing;
const originalPublished = PublicationService.markPublished;
const originalFailed = PublicationService.markFailed;
const originalFacebookPublish = facebookService.publishFacebookContent;
const originalInstagramPublish = instagramService.publishInstagramContent;
const originalGetPending = PublicationService.getPendingPublications;
const originalContentUpdate = Content.updateOne;

afterEach(() => {
  (PublicationService as any).createPublication = originalCreate;
  (PublicationService as any).startPublishing = originalStart;
  (PublicationService as any).markPublished = originalPublished;
  (PublicationService as any).markFailed = originalFailed;
  (facebookService as any).publishFacebookContent = originalFacebookPublish;
  (instagramService as any).publishInstagramContent = originalInstagramPublish;
  (PublicationService as any).getPendingPublications = originalGetPending;
  Content.updateOne = originalContentUpdate;
});

test('records independent Facebook and Instagram outcomes', async () => {
  const publicationIds = [new Types.ObjectId(), new Types.ObjectId()];
  const failed: Array<{ id: Types.ObjectId; message: string }> = [];
  let createIndex = 0;
  (PublicationService as any).createPublication = async () => ({ _id: publicationIds[createIndex++] });
  (PublicationService as any).startPublishing = async () => undefined;
  (PublicationService as any).markPublished = async (id: Types.ObjectId) => ({ _id: id });
  (PublicationService as any).markFailed = async (id: Types.ObjectId, _workspace: Types.ObjectId, message: string) => {
    failed.push({ id, message });
    return { _id: id };
  };
  (facebookService as any).publishFacebookContent = async () => ({ platformPostId: 'fb-post-1' });
  (instagramService as any).publishInstagramContent = async () => {
    throw Object.assign(new Error('provider token leaked'), { status: 502, code: 'IG_CONTAINER_ERROR' });
  };

  const results = await publishContentToPlatforms({
    workspaceId,
    contentId,
    targets: [
      { platform: 'facebook', socialAccountId: facebookAccountId },
      { platform: 'instagram', socialAccountId: instagramAccountId },
    ],
  });

  assert.deepEqual(results.map((result) => result.status), ['published', 'failed']);
  assert.equal(results[0].platformPostId, 'fb-post-1');
  assert.equal(results[1].error?.message, 'Publication outcome could not be confirmed.');
  assert.equal(results[1].error?.code, 'PROVIDER_OUTCOME_UNKNOWN');
  assert.equal(results[1].error?.message.includes('token'), false);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].id, publicationIds[1]);
});

test('does not persist unsafe provider error codes', async () => {
  const failed: Array<{ message: string; code?: string }> = [];
  (PublicationService as any).createPublication = async () => ({ _id: new Types.ObjectId() });
  (PublicationService as any).startPublishing = async () => undefined;
  (PublicationService as any).markFailed = async (
    _id: Types.ObjectId,
    _workspace: Types.ObjectId,
    message: string,
    code?: string
  ) => {
    failed.push({ message, code });
    return { _id: new Types.ObjectId() };
  };
  (facebookService as any).publishFacebookContent = async () => {
    throw Object.assign(new Error('secret token detail'), { status: 502, code: 'secret token detail' });
  };

  await publishContentToPlatforms({
    workspaceId,
    contentId,
    targets: [{ platform: 'facebook', socialAccountId: facebookAccountId }],
  });

  assert.deepEqual(failed, [{ message: 'Publication outcome could not be confirmed.', code: 'PROVIDER_OUTCOME_UNKNOWN' }]);
});

test('does not retry when a provider outcome is unknown after a server failure', async () => {
  let retryAt: Date | undefined;
  (PublicationService as any).createPublication = async () => ({ _id: new Types.ObjectId() });
  (PublicationService as any).startPublishing = async () => ({ attempts: 1 });
  (PublicationService as any).markFailed = async (
    _id: Types.ObjectId,
    _workspace: Types.ObjectId,
    _message: string,
    _code: string | undefined,
    scheduledRetryAt?: Date
  ) => {
    retryAt = scheduledRetryAt;
    return { _id: new Types.ObjectId() };
  };
  (facebookService as any).publishFacebookContent = async () => {
    throw Object.assign(new Error('temporary provider outage'), { status: 503, code: 'FB_TEMPORARY' });
  };

  const results = await publishContentToPlatforms({
    workspaceId,
    contentId,
    targets: [{ platform: 'facebook', socialAccountId: facebookAccountId }],
  });

  assert.equal(results[0].status, 'failed');
  assert.equal(retryAt, undefined);
  assert.equal(results[0].error?.code, 'PROVIDER_OUTCOME_UNKNOWN');
});

test('returns a failure result when publication setup fails for one target', async () => {
  (PublicationService as any).createPublication = async () => {
    throw Object.assign(new Error('cross workspace'), { status: 404 });
  };

  const results = await publishContentToPlatforms({
    workspaceId,
    contentId,
    targets: [{ platform: 'facebook', socialAccountId: facebookAccountId }],
  });

  assert.deepEqual(results, [{
    platform: 'facebook',
    status: 'failed',
    publicationId: undefined,
    error: { message: 'Publication failed.' },
  }]);
});

test('executes pending scheduled publications and marks content published after success', async () => {
  const updates: unknown[] = [];
  (PublicationService as any).getPendingPublications = async () => [
    { _id: new Types.ObjectId(), platform: 'facebook', socialAccount: facebookAccountId },
  ];
  (PublicationService as any).createPublication = async () => ({ _id: new Types.ObjectId() });
  (PublicationService as any).startPublishing = async () => undefined;
  (PublicationService as any).markPublished = async (id: Types.ObjectId) => ({ _id: id });
  (facebookService as any).publishFacebookContent = async () => ({ platformPostId: 'scheduled-post-1' });
  (Content as any).updateOne = async (query: unknown, update: unknown) => {
    updates.push({ query, update });
    return { modifiedCount: 1 };
  };

  const results = await publishScheduledContent({ _id: contentId, workspace: workspaceId });

  assert.equal(results[0].status, 'published');
  assert.deepEqual(updates, [{
    query: { _id: contentId, workspace: workspaceId, status: 'scheduled' },
    update: { $set: { status: 'published' } },
  }]);
});
