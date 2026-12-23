/**
 * Contract tests against the real application over HTTP, with a real database and Redis.
 * Only outside services are replaced: Meta's Graph API and Cloudinary.
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, afterEach, before, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app, { apiRouters } from '../app';
import cloudinary from '../config/cloudinary';
import { closeRedisConnection } from '../config/redis';
import { endpoints, EndpointContract, EndpointName } from '../contracts';
import { AdCampaign } from '../models/AdCampaign';
import { Content } from '../models/Content';
import { Metric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { addToDeadLetterQueue } from '../queues/dead-letter.queue';
import { closeAllQueues } from '../queues/queue-factory';
import { QUEUE_NAMES } from '../queues/queue-names';
import {
  createAdAccount,
  createMetaOAuthState,
  createPendingMetaConnection,
  createSocialAccount,
} from '../services/meta.service';
import { createContractClient } from './support/contract-client';
import { connectTestDatabase } from './support/test-environment';

const SECRET_TOKEN = 'provider-token-must-never-leak';
const PROVIDER_DETAIL = 'provider-detail-must-never-leak';
const realFetch = global.fetch;
const realUpload = cloudinary.uploader.upload_stream;
const realDestroy = cloudinary.uploader.destroy;
type MetaReply = { status?: number; body: unknown };
let metaReply: (url: URL, init?: RequestInit) => MetaReply;

let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Account {
  token: string;
  userId: string;
  workspaceId: string;
}
let owner: Account;
let stranger: Account;
let facebookId: string;
let instagramId: string;
let adAccountId: string;

async function signUp(label: string): Promise<Account> {
  const { body } = await call('register', {
    body: {
      email: `contract-${label}-${new Types.ObjectId()}@example.test`,
      password: 'Password123',
      firstName: 'Con',
      lastName: 'Tract',
      workspaceName: `Contract ${label}`,
    },
  });
  return {
    token: body.data.accessToken,
    userId: body.data.user.id,
    workspaceId: body.data.workspace.id,
  };
}

async function publishedContent(platform: 'facebook' | 'instagram' = 'facebook') {
  const content = await Content.create({
    workspace: owner.workspaceId,
    createdBy: owner.userId,
    caption: 'Published',
    status: 'published',
  });
  const publication = await Publication.create({
    workspace: owner.workspaceId,
    content: content._id,
    socialAccount: platform === 'facebook' ? facebookId : instagramId,
    platform,
    status: 'published',
    attempts: 1,
    platformPostId: `post-${content._id}`,
    publishedAt: new Date(),
  });
  return { id: content._id.toString(), publicationId: publication._id };
}

before(async () => {
  await connectTestDatabase('socialconnect_contract_test');
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'graph.facebook.com') return realFetch(input, init);
    const reply = metaReply(url, init);
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  }) as typeof fetch;

  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  owner = await signUp('owner');
  stranger = await signUp('stranger');
  const page = { accountName: 'Test Page', pageId: 'page-1', pageAccessToken: SECRET_TOKEN };
  facebookId = (
    await createSocialAccount(owner.workspaceId, {
      ...page,
      platform: 'facebook',
      platformAccountId: 'page-1',
      instagramAccount: null,
    })
  ).id;
  instagramId = (
    await createSocialAccount(owner.workspaceId, {
      ...page,
      platform: 'instagram',
      platformAccountId: 'ig-1',
      tokenExpiresAt: new Date(Date.now() + 86_400_000),
      instagramAccount: { id: 'ig-1' },
    })
  ).id;
  adAccountId = (
    await createAdAccount(owner.workspaceId, {
      adAccountId: 'act_1',
      accountName: 'Test Ads',
      userAccessToken: SECRET_TOKEN,
    })
  ).id;
});

afterEach(() => {
  metaReply = () => {
    throw new Error('Unexpected Meta request');
  };
  cloudinary.uploader.upload_stream = realUpload;
  cloudinary.uploader.destroy = realDestroy;
});

after(async () => {
  global.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Registry ---------------------------------------------------------------

test('the registry and the Express routes list exactly the same endpoints', () => {
  const routes = apiRouters.flatMap(([mount, router]) =>
    router.stack.flatMap((layer) => {
      const route = layer.route as
        | { path: string; stack: Array<{ method: string }> }
        | undefined;
      if (!route) return [];
      const methods = new Set(route.stack.map((handler) => handler.method.toUpperCase()));
      return [...methods].map((method) => `${method} ${`${mount}${route.path}`.replace(/\/$/, '')}`);
    })
  );
  const registered = Object.values(endpoints).map(({ method, path }) => `${method} ${path}`);
  assert.deepEqual([...new Set(routes)].sort(), registered.sort());
});

test('every protected endpoint refuses a missing token in the standard format', async () => {
  for (const [name, endpoint] of Object.entries(endpoints) as Array<
    [EndpointName, EndpointContract]
  >) {
    if (endpoint.access === 'public') continue;
    const params = Object.fromEntries(
      [...endpoint.path.matchAll(/:(\w+)/g)].map(([, key]) => [key, new Types.ObjectId().toString()])
    );
    const { status, body } = await call(name, { params });
    assert.equal(status, 401, name);
    assert.equal(body.error.code, 'AUTHENTICATION_ERROR', name);
  }
});

// --- Errors -----------------------------------------------------------------

test('client mistakes get a 4xx code in the standard format', async () => {
  const token = owner.token;
  const id = (await call('createContent', { token, body: {} })).body.data.id;

  const unknown = await realFetch(`${baseUrl}/no-such-route`);
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json() as any).error.code, 'NOT_FOUND');

  const malformed = await realFetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email":',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json() as any).error.code, 'VALIDATION_ERROR');

  const badId = await call('getContent', { token, params: { id: 'nope' } });
  assert.equal(badId.status, 400);
  assert.ok(badId.body.error.data.fields.id);

  const missing = await call('getContent', { token, params: { id: new Types.ObjectId().toString() } });
  assert.equal(missing.status, 404);

  const longCaption = await call('createContent', { token, body: { caption: 'x'.repeat(2201) } });
  assert.equal(longCaption.status, 400);
  assert.ok(longCaption.body.error.data.fields.caption);

  const longName = await call('register', {
    body: { email: 'a@example.test', password: 'Password123', firstName: 'x'.repeat(21), lastName: 'y', workspaceName: 'z' },
  });
  assert.equal(longName.status, 400);
  assert.ok(longName.body.error.data.fields.firstName);

  const wrongType = new FormData();
  wrongType.append('file', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
  assert.equal((await call('uploadMedia', { token, params: { id }, form: wrongType })).status, 400);

  const tooLarge = new FormData();
  tooLarge.append('file', new Blob([Buffer.alloc(10 * 1024 * 1024 + 1)], { type: 'image/png' }), 'a.png');
  const large = await call('uploadMedia', { token, params: { id }, form: tooLarge });
  assert.equal(large.status, 413);
  assert.equal(large.body.error.code, 'PAYLOAD_TOO_LARGE');
});

test('pagination limits are enforced', async () => {
  for (const query of [{ limit: '101' }, { limit: '0' }, { page: '0' }, { page: 'x' }]) {
    const { status } = await call('listContent', { token: owner.token, query: query as unknown as Record<string, string> });
    assert.equal(status, 400, JSON.stringify(query));
  }
});

test('rate limiting uses the standard format', async () => {
  let last;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    last = await call('resetPassword', { body: { token: 'a'.repeat(64), password: 'Password123' } });
  }
  assert.equal(last?.status, 429);
  assert.equal(last?.body.error.code, 'RATE_LIMIT_EXCEEDED');
  assert.ok(last?.body.error.data.retryAfter > 0);
});

// --- Authentication ---------------------------------------------------------

test('authentication endpoints', async () => {
  const email = `contract-login-${new Types.ObjectId()}@example.test`;
  await call('register', {
    body: { email, password: 'Password123', firstName: 'A', lastName: 'B', workspaceName: 'C' },
  });
  const login = await call('login', { body: { email, password: 'Password123' } });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.email, email);
  assert.equal((await call('login', { body: { email, password: 'wrong' } })).status, 401);
  assert.equal((await call('forgotPassword', { body: { email: 'nobody@example.test' } })).status, 200);
  assert.equal((await call('verifyEmail', { body: { token: 'b'.repeat(64) } })).status, 401);
  assert.equal((await call('checkToken', { token: login.body.data.accessToken })).status, 200);
});

// --- Accounts ---------------------------------------------------------------

test('accounts: lists connected accounts without credentials', async () => {
  const { status, body, text } = await call('listSocialAccounts', { token: owner.token });
  assert.equal(status, 200);
  assert.deepEqual(body.data.map((account: any) => account.id).sort(), [facebookId, instagramId].sort());
  assert.equal(body.data.find((account: any) => account.id === facebookId).tokenExpiresAt, null);
  assert.ok(!/token["_-]?(value|secret)|encrypted/i.test(text));

  const other = await call('listSocialAccounts', { token: stranger.token });
  assert.deepEqual(other.body.data, []);
});

test('accounts: authorization URLs', async () => {
  for (const name of ['connectMeta', 'connectMetaAds'] as const) {
    const { status, body } = await call(name, { token: owner.token });
    assert.equal(status, 200);
    assert.equal(new URL(body.data.url).hostname, 'www.facebook.com');
  }
});

test('accounts: discovery, selection, checking and disconnection', async () => {
  metaReply = (url) => {
    if (url.pathname.endsWith('/debug_token')) {
      return { body: { data: { app_id: 'test-app-id', is_valid: true, expires_at: 0, scopes: ['pages_show_list', 'ads_read'] } } };
    }
    if (url.pathname.endsWith('/oauth/access_token')) return { body: { access_token: SECRET_TOKEN } };
    if (url.pathname.endsWith('/me/accounts')) {
      return { body: { data: [
        { id: 'page-2', name: 'Second Page', access_token: SECRET_TOKEN, instagram_business_account: { id: 'ig-2' } },
        { id: 'page-3', name: 'No Instagram', access_token: SECRET_TOKEN },
      ] } };
    }
    if (url.pathname.endsWith('/me/adaccounts')) return { body: { data: [{ id: 'act_2', name: 'Ads', account_id: '2' }] } };
    if (url.pathname.endsWith('/ig-2')) return { body: { id: 'ig-2', username: 'second' } };
    if (url.pathname.endsWith('/page-2')) {
      return { body: { id: 'page-2', name: 'Second Page', access_token: SECRET_TOKEN, instagram_business_account: { id: 'ig-2' } } };
    }
    throw new Error(`Unexpected Meta path ${url.pathname}`);
  };

  const state = await createMetaOAuthState(owner.userId, owner.workspaceId);
  const found = await call('completeMetaConnection', { token: owner.token, body: { code: 'code', state } });
  assert.equal(found.status, 200);
  assert.ok(!found.text.includes(SECRET_TOKEN));
  assert.equal(found.body.data.pages[0].instagramAccount.username, 'second');
  assert.equal(found.body.data.pages[1].instagramAccount, null);
  const connectionId = found.body.data.connectionId;

  const selected = await call('selectSocialAccount', {
    token: owner.token,
    body: { connectionId, pageId: 'page-2', platform: 'instagram' },
  });
  assert.equal(selected.status, 201);
  assert.ok(!selected.text.includes(SECRET_TOKEN));

  const ad = await call('selectAdAccount', { token: owner.token, body: { connectionId, adAccountId: 'act_2' } });
  assert.equal(ad.status, 201);

  const accountId = selected.body.data.id;
  assert.equal((await call('verifySocialAccount', { token: owner.token, params: { accountId } })).status, 200);
  assert.equal((await call('disconnectSocialAccount', { token: stranger.token, params: { accountId } })).status, 404);
  assert.equal((await call('disconnectSocialAccount', { token: owner.token, params: { accountId } })).status, 200);
  assert.equal((await call('disconnectAdAccount', { token: stranger.token, params: { id: ad.body.data.id } })).status, 404);
  assert.equal((await call('disconnectAdAccount', { token: owner.token, params: { id: ad.body.data.id } })).status, 200);

  const adAccounts = await call('listAdAccounts', { token: owner.token });
  assert.ok(adAccounts.body.data.some((account: any) => account.id === adAccountId));
});

test('accounts: Meta failures are reported without provider details', async () => {
  const connectionId = await createPendingMetaConnection(owner.userId, owner.workspaceId, SECRET_TOKEN, [
    { pageId: 'page-9', pageName: 'Nine', instagramAccount: null },
  ]);
  for (const [metaStatus, expected] of [[400, 400], [500, 502]] as const) {
    metaReply = () => ({ status: metaStatus, body: { error: { message: PROVIDER_DETAIL, code: 190 } } });
    const result = await call('selectSocialAccount', {
      token: owner.token,
      body: { connectionId, pageId: 'page-9', platform: 'facebook' },
    });
    assert.equal(result.status, expected);
    assert.ok(!result.text.includes(PROVIDER_DETAIL));
  }

  const invented = await call('completeMetaConnection', { token: owner.token, body: { code: 'x', state: 'a.b' } });
  assert.equal(invented.status, 400);
});

// --- Publishing -------------------------------------------------------------

test('publishing: draft lifecycle, clearing a caption and pagination', async () => {
  const { token } = stranger;
  const ids: string[] = [];
  for (const caption of ['one', 'two', 'three']) {
    ids.push((await call('createContent', { token, body: { caption } })).body.data.id);
  }
  const first = await call('listContent', { token, query: { limit: '2' } });
  assert.deepEqual(first.body.pagination, { page: 1, limit: 2, total: 3, totalPages: 2 });
  assert.deepEqual(first.body.data.map((item: any) => item.caption), ['three', 'two']);
  const second = await call('listContent', { token, query: { limit: '2', page: '2' } });
  assert.deepEqual(second.body.data.map((item: any) => item.caption), ['one']);
  assert.equal((await call('listContent', { token, query: { status: 'published' } })).body.pagination.total, 0);

  const params = { id: ids[0] };
  assert.equal((await call('updateContent', { token, params, body: {} })).body.data.caption, 'one');
  assert.equal((await call('updateContent', { token, params, body: { caption: '' } })).body.data.caption, null);
  assert.equal((await call('getContent', { token: owner.token, params })).status, 404);
});

test('publishing: "now" is accepted and past times are refused', async () => {
  const { token } = owner;
  const targets = [{ platform: 'facebook', socialAccountId: facebookId }];
  const id = (await call('createContent', { token, body: { caption: 'Now' } })).body.data.id;

  const past = await call('scheduleContent', { token, params: { id }, body: { scheduledAt: new Date(Date.now() - 1000).toISOString(), targets } });
  assert.equal(past.status, 400);
  const absent = await call('scheduleContent', { token, params: { id }, body: { targets } });
  assert.equal(absent.status, 400, 'a missing time must never publish immediately');
  const foreignTarget = await call('scheduleContent', { token, params: { id }, body: { scheduledAt: 'now', targets: [{ platform: 'facebook', socialAccountId: new Types.ObjectId().toString() }] } });
  assert.equal(foreignTarget.status, 400);

  // No worker runs in this process, so the job is queued but nothing is published.
  const now = await call('scheduleContent', { token, params: { id }, body: { scheduledAt: 'now', targets } });
  assert.equal(now.status, 200);
  assert.equal(now.body.data.status, 'scheduled');
  assert.ok(Math.abs(Date.parse(now.body.data.scheduledAt) - Date.now()) < 10_000);

  const publications = await call('listPublications', { token, params: { contentId: id } });
  assert.equal(publications.body.data.length, 1);
  assert.equal(publications.body.data[0].status, 'pending');
  assert.equal(publications.body.data[0].error, null);
  assert.equal((await call('scheduleContent', { token, params: { id }, body: { scheduledAt: 'now', targets } })).status, 409);

  const jobs = await call('listQueueJobs', { token, params: { queueName: QUEUE_NAMES.SCHEDULED_PUBLISHING }, query: { status: 'waiting' } });
  assert.ok(jobs.body.data.some((job: any) => job.data.contentId === id));
});

test('publishing: every publication state is represented', async () => {
  const { token } = owner;
  const content = await Content.create({ workspace: owner.workspaceId, createdBy: owner.userId, status: 'scheduled', scheduledAt: new Date() });
  const base = { workspace: owner.workspaceId, content: content._id };
  await Publication.create([
    { ...base, socialAccount: facebookId, platform: 'facebook', status: 'publishing', attempts: 1, lastAttemptAt: new Date() },
    { ...base, socialAccount: instagramId, platform: 'instagram', status: 'failed', attempts: 1, error: { message: 'Provider rejected the publication.', code: 'X1' } },
  ]);
  const { body } = await call('listPublications', { token, params: { contentId: content._id.toString() } });
  const byPlatform = Object.fromEntries(body.data.map((item: any) => [item.platform, item]));
  assert.equal(byPlatform.facebook.status, 'publishing');
  assert.deepEqual(byPlatform.instagram.error, { message: 'Provider rejected the publication.', code: 'X1' });

  const foreign = await call('listPublications', { token: stranger.token, params: { contentId: content._id.toString() } });
  assert.deepEqual(foreign.body.data, []);
});

test('publishing: media', async () => {
  const { token } = owner;
  const id = (await call('createContent', { token, body: {} })).body.data.id;
  cloudinary.uploader.upload_stream = ((_options: unknown, done: Function) => ({
    end: () => done(undefined, { secure_url: 'https://res.cloudinary.com/x/a.png', public_id: 'a', format: 'png', bytes: 8 }),
  })) as unknown as typeof realUpload;
  cloudinary.uploader.destroy = (async () => ({ result: 'ok' })) as unknown as typeof realDestroy;

  const form = new FormData();
  form.append('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'a.png');
  const uploaded = await call('uploadMedia', { token, params: { id }, form });
  assert.equal(uploaded.status, 201);
  assert.equal((await call('listMedia', { token, params: { id } })).body.data.length, 1);
  const params = { contentId: id, mediaId: uploaded.body.data.id };
  assert.equal((await call('deleteMedia', { token: stranger.token, params })).status, 404);
  assert.equal((await call('deleteMedia', { token, params })).status, 200);
});

// --- Comments ---------------------------------------------------------------

test('comments: list, paginate and reply', async () => {
  const { token } = owner;
  const { id } = await publishedContent();
  metaReply = (_url, init) =>
    init?.method === 'POST'
      ? { body: { id: 'reply-1' } }
      : { body: { data: [
          { id: 'c1', message: 'First', from: { id: 'u1', name: 'Ada' }, created_time: '2026-12-01T10:00:00+0000', can_reply: true },
          { id: 'c2', message: 'Second' },
        ] } };

  const { status, body } = await call('listComments', { token, params: { id }, query: { platform: 'facebook' } });
  assert.equal(status, 200);
  assert.equal(body.pagination.total, 2);
  assert.equal(body.data[0].authorName, 'Ada');
  assert.equal(body.data[0].postedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(body.data[0].canReply, true);
  assert.equal(body.data[1].authorName, null);
  assert.equal(body.data[1].postedAt, null);

  const page2 = await call('listComments', { token, params: { id }, query: { platform: 'facebook', limit: '1', page: '2' } });
  assert.deepEqual(page2.body.data.map((comment: any) => comment.message), ['Second']);

  const commentId = body.data[0].id;
  const reply = await call('replyToComment', { token, params: { id, commentId }, body: { message: 'Thanks' } });
  assert.equal(reply.status, 201);
  assert.equal(reply.body.data.parentComment, commentId);
  assert.equal((await call('replyToComment', { token: stranger.token, params: { id, commentId }, body: { message: 'Hi' } })).status, 404);
  assert.equal((await call('replyToComment', { token, params: { id, commentId }, body: { message: '  ' } })).status, 400);
  assert.equal((await call('replyToComment', { token, params: { id, commentId: body.data[1].id }, body: { message: 'Hi' } })).status, 409);
});

test('comments: Instagram timestamps, missing publications and provider failures', async () => {
  const { token } = owner;
  const { id } = await publishedContent('instagram');
  metaReply = () => ({ body: { data: [{ id: 'ig-c1', text: 'Nice', timestamp: '2026-12-02T08:30:00+0000' }] } });
  const listed = await call('listComments', { token, params: { id }, query: { platform: 'instagram' } });
  assert.equal(listed.body.data[0].message, 'Nice');
  assert.equal(listed.body.data[0].postedAt, '2026-12-02T08:30:00.000Z');

  assert.equal((await call('listComments', { token, params: { id }, query: { platform: 'facebook' } })).status, 404);
  metaReply = () => ({ status: 503, body: { error: { message: PROVIDER_DETAIL } } });
  const failed = await call('listComments', { token, params: { id }, query: { platform: 'instagram' } });
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error.code, 'EXTERNAL_SERVICE_ERROR');
  assert.ok(!failed.text.includes(PROVIDER_DETAIL));
});

// --- Analytics --------------------------------------------------------------

test('analytics: content insights and stored metrics', async () => {
  const { token } = owner;
  const { id, publicationId } = await publishedContent();
  metaReply = () => ({ body: { data: [{ name: 'post_engagements', period: 'lifetime', values: [{ value: 7 }] }] } });
  const live = await call('getContentInsights', { token, params: { id }, query: { platform: 'facebook' } });
  assert.equal(live.status, 200);
  assert.equal(live.body.data[0].name, 'post_engagements');
  assert.equal(live.body.data[0].value, 7);

  await Metric.create({
    workspace: owner.workspaceId, content: id, publication: publicationId, socialAccount: facebookId,
    platform: 'facebook', name: 'post_engagements', value: 3, period: 'lifetime',
    measuredAt: new Date('2026-12-01T00:00:00Z'), sourceMetric: 'post_engagements',
  });
  const stored = await call('listMetrics', { token, query: { contentId: id, limit: '1' } });
  assert.equal(stored.body.pagination.total, 2);
  assert.equal(stored.body.data[0].value, 7, 'newest first');
  assert.equal((await call('listMetrics', { token: stranger.token })).body.pagination.total, 0);

  assert.equal((await call('getContentInsights', { token, params: { id }, query: { platform: 'instagram' } })).status, 404);
  assert.equal((await call('getContentInsights', { token, params: { id } })).status, 400);
});

test('analytics: campaigns', async () => {
  const { token } = owner;
  metaReply = (url) =>
    url.pathname.endsWith('/insights')
      ? { body: { data: [{ impressions: '0', clicks: '3' }] } }
      : { body: { data: [{ id: 'camp-1', name: 'Campaign', status: 'ACTIVE' }] } };

  const synced = await call('syncCampaigns', { token, body: { adAccountId } });
  assert.equal(synced.status, 200);
  assert.equal(synced.body.data.syncedCount, 1);
  assert.equal((await call('syncCampaigns', { token, body: { adAccountId: 'act_1' } })).status, 400);
  assert.equal((await call('syncCampaigns', { token: stranger.token, body: { adAccountId } })).status, 404);

  const listed = await call('listCampaigns', { token, query: { adAccountId } });
  assert.equal(listed.body.pagination.total, 1);
  assert.equal(listed.body.data[0].objective, null);
  const params = { id: listed.body.data[0].id };

  const insights = await call('getCampaignInsights', { token, params, query: { dateStart: '2026-12-01', dateStop: '2026-12-02' } });
  assert.equal(insights.body.data.impressions, 0, 'zero is a value');
  assert.equal(insights.body.data.spend, null, 'missing is not zero');
  for (const query of [
    { dateStart: '2026-01-01', dateStop: '2026-12-01' },
    { dateStart: '2026-12-02', dateStop: '2026-12-01' },
    { dateStart: 'x', dateStop: 'y' },
  ]) {
    assert.equal((await call('getCampaignInsights', { token, params, query })).status, 400);
  }

  metaReply = () => ({ status: 400, body: { error: { message: PROVIDER_DETAIL } } });
  const failed = await call('syncCampaigns', { token, body: { adAccountId } });
  assert.equal(failed.status, 400);
  assert.ok(!failed.text.includes(PROVIDER_DETAIL));
  await AdCampaign.deleteMany({ workspace: owner.workspaceId });
});

// --- Jobs -------------------------------------------------------------------

test('jobs: workspace and operator endpoints', async () => {
  const { token } = owner;
  const queueName = QUEUE_NAMES.SCHEDULED_PUBLISHING;
  const jobId = await addToDeadLetterQueue({
    originalQueue: queueName, originalJobId: `contract-${owner.workspaceId}`, originalJobName: 'none',
    originalJobData: { workspaceId: owner.workspaceId }, failureReason: 'Test', attemptsMade: 3,
  });
  for (const name of ['getWorkspaceJobs', 'getWorkspaceRateLimits', 'getDeadLetterStats', 'listDeadLetterJobs'] as const) {
    assert.equal((await call(name, { token })).status, 200, name);
  }
  assert.equal((await call('getQueueJob', { token, params: { queueName: QUEUE_NAMES.DEAD_LETTER, jobId } })).status, 200);
  assert.equal((await call('listQueueJobs', { token, params: { queueName: 'no-such-queue' } })).status, 404);
  assert.equal((await call('retryDeadLetterJob', { token, params: { jobId: 'missing' } })).status, 404);
  assert.equal((await call('retryDeadLetterJob', { token, params: { jobId } })).status, 200);

  process.env.OPERATOR_USER_IDS = owner.userId;
  try {
    for (const name of ['getJobsHealth', 'getJobsMetrics', 'listQueueMetrics'] as const) {
      assert.equal((await call(name, { token })).status, 200, name);
    }
    assert.equal((await call('getQueueMetrics', { token, params: { queueName } })).status, 200);
    assert.equal((await call('getQueueMetrics', { token, params: { queueName: 'no-such-queue' } })).status, 404);
  } finally {
    process.env.OPERATOR_USER_IDS = '';
  }
});

// --- Documentation ----------------------------------------------------------

test('the published OpenAPI document covers every endpoint', async () => {
  const response = await realFetch(baseUrl.replace('/api/v1', '/api-docs.json'));
  assert.equal(response.status, 200);
  const spec = (await response.json()) as any;
  for (const [name, endpoint] of Object.entries(endpoints) as Array<[string, EndpointContract]>) {
    const path = endpoint.path.replace(/:(\w+)/g, '{$1}');
    const operation = spec.paths[path]?.[endpoint.method.toLowerCase()];
    assert.equal(operation?.operationId, name);
    if (endpoint.status === 302) continue;
    const schema = operation.responses[endpoint.status].content['application/json'].schema;
    assert.ok(schema.properties.data, `${name} documents its response`);
  }
});
