import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Metric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import * as metaService from '../services/meta.service';
import { syncPublicationInsights } from '../services/insights.service';
import { listMetrics } from '../services/analytics.service';

const originalFetch = globalThis.fetch;
const originalContentFindOne = Content.findOne;
const originalPublicationFindOne = Publication.findOne;
const originalSocialAccountFindOne = SocialAccount.findOne;
const originalMetricFindOneAndUpdate = Metric.findOneAndUpdate;
const originalToken = metaService.getSocialAccountAccessToken;
const originalMetricFind = Metric.find;

afterEach(() => {
  globalThis.fetch = originalFetch;
  Content.findOne = originalContentFindOne;
  Publication.findOne = originalPublicationFindOne;
  SocialAccount.findOne = originalSocialAccountFindOne;
  Metric.findOneAndUpdate = originalMetricFindOneAndUpdate;
  (metaService as any).getSocialAccountAccessToken = originalToken;
  Metric.find = originalMetricFind;
});

test('retrieves and normalizes Instagram metrics using an explicit allowlist', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  const publicationId = new Types.ObjectId();
  const accountId = new Types.ObjectId();
  let requestedUrl = '';
  const writes: unknown[] = [];

  (Content as any).findOne = () => ({ lean: async () => ({ _id: contentId, workspace: workspaceId }) });
  (Publication as any).findOne = () => ({ lean: async () => ({
    _id: publicationId,
    socialAccount: accountId,
    platform: 'instagram',
    platformPostId: 'media-1',
    status: 'published',
  }) });
  (SocialAccount as any).findOne = () => ({ lean: async () => ({
    _id: accountId,
    platform: 'instagram',
    status: 'connected',
  }) });
  (metaService as any).getSocialAccountAccessToken = async () => 'server-only-token';
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    requestedUrl = input.toString();
    return new Response(JSON.stringify({ data: [
      { name: 'engagement', period: 'lifetime', values: [{ value: 8 }] },
      { name: 'impressions', period: 'lifetime', values: [{ value: 'invalid' }] },
    ] }), { status: 200 });
  }) as typeof fetch;
  (Metric as any).findOneAndUpdate = (query: unknown, update: unknown) => {
    writes.push({ query, update });
    return { lean: async () => ({ ...query as object, ...update as object }) };
  };

  const metrics = await syncPublicationInsights(contentId, workspaceId, 'instagram');

  assert.match(requestedUrl, /\/media-1\/insights\?metric=engagement%2Cimpressions%2Creach$/);
  assert.equal(metrics.length, 1);
  assert.equal((writes[0] as any).update.$set.value, 8);
  assert.equal((writes[0] as any).update.$set.platform, 'instagram');
});

test('rejects insights when the publication is not published in the workspace', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  (Content as any).findOne = () => ({ lean: async () => ({ _id: contentId, workspace: workspaceId }) });
  (Publication as any).findOne = () => ({ lean: async () => null });

  await assert.rejects(
    syncPublicationInsights(contentId, workspaceId, 'facebook'),
    (error: { status?: number }) => error.status === 404
  );
});

test('lists metrics with workspace, platform, content, sort, and limit constraints', async () => {
  const workspaceId = new Types.ObjectId();
  const contentId = new Types.ObjectId();
  let query: unknown;
  let sort: unknown;
  let skip: unknown;
  let limit: unknown;
  let countQuery: unknown;
  (Metric as any).countDocuments = async (requestedQuery: unknown) => {
    countQuery = requestedQuery;
    return 45;
  };

  (Metric as any).find = (requestedQuery: unknown) => {
    query = requestedQuery;
    return {
      sort(requestedSort: unknown) {
        sort = requestedSort;
        return {
          skip(requestedSkip: number) {
            skip = requestedSkip;
            return {
              limit(requestedLimit: number) {
                limit = requestedLimit;
                return { lean: async () => [] };
              },
            };
          },
        };
      },
    };
  };

  const result = await listMetrics(
    { workspaceId, contentId, platform: 'facebook' },
    { page: 3, limit: 20 }
  );

  assert.deepEqual(query, { workspace: workspaceId, platform: 'facebook', content: contentId });
  assert.deepEqual(sort, { measuredAt: -1, name: 1, _id: 1 });
  assert.deepEqual(countQuery, query);
  assert.equal(skip, 40);
  assert.equal(limit, 20);
  assert.deepEqual(result.pagination, { page: 3, limit: 20, total: 45, totalPages: 3 });
});