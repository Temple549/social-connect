/**
 * Comments, insights and ads through the real API, MongoDB, Redis and workers. Only Meta is
 * replaced, by a stand-in that refuses unknown metrics, unknown fields and unsigned calls.
 */
process.env.REDIS_DB = '13'; // This suite empties Redis; the others must not notice
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import { POST_METRICS, type Platform } from '../contracts';
import { AdAccount } from '../models/AdAccount';
import { AdCampaign } from '../models/AdCampaign';
import { Comment } from '../models/Comment';
import { Content } from '../models/Content';
import { Metric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { initAnalyticsSyncQueue, initAnalyticsSyncWorker } from '../queues/analytics-sync.queue';
import { initCommentSyncQueue, initCommentSyncWorker } from '../queues/comment-sync.queue';
import { closeAllQueues } from '../queues/queue-factory';
import { syncComments } from '../services/comment.service';
import { syncDueEngagement, syncIntervalMs } from '../services/engagement-sync.service';
import { createAdAccount, createSocialAccount } from '../services/meta.service';
import { createContractClient } from './support/contract-client';
import { FakeEngagement } from './support/fake-engagement';
import { connectTestDatabase } from './support/test-environment';

const HOUR = 3_600_000;
const meta = new FakeEngagement();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Person { token: string; userId: string; workspaceId: string }
let owner: Person;
let stranger: Person;
const accounts = {} as Record<Platform, string>;

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'E', lastName: 'T', workspaceName: label },
  });
  return { token: body.data.accessToken, userId: body.data.user.id, workspaceId: body.data.workspace.id };
}
const connect = async (platform: Platform) =>
  (await createSocialAccount(owner.workspaceId, {
    platform, platformAccountId: `${platform}-account`, accountName: `My ${platform}`, pageId: 'page', pageAccessToken: 'secret-token', instagramAccount: null,
  } as Parameters<typeof createSocialAccount>[1])).id;

async function published(platform: Platform = 'facebook', ageMs = HOUR, extra: object = {}) {
  const content = await Content.create({ workspace: owner.workspaceId, createdBy: owner.userId, caption: 'Post', status: 'published' });
  const publication = await Publication.create({
    workspace: owner.workspaceId, content: content._id, socialAccount: accounts[platform], platform, status: 'published', attempts: 1,
    platformAccountId: `${platform}-account`, platformPostId: `${platform === 'instagram' ? 'ig' : 'fb'}-${content._id}`,
    publishedAt: new Date(Date.now() - ageMs), ...extra,
  });
  return { id: content._id.toString(), content: content._id as Types.ObjectId, publication: publication._id as Types.ObjectId };
}

const list = (id: string, platform: Platform = 'facebook', query: Record<string, string> = {}, token = owner.token) =>
  call('listComments', { token, params: { id }, query: { platform, ...query } });
const reply = (id: string, commentId: string, message: string, token = owner.token) =>
  call('replyToComment', { token, params: { id, commentId }, body: { message } });
const insights = (id: string, platform: Platform = 'facebook') =>
  call('getContentInsights', { token: owner.token, params: { id }, query: { platform } });
const workspace = () => new Types.ObjectId(owner.workspaceId);

before(async () => {
  await connectTestDatabase('socialconnect_engagement_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Comment.init(), Metric.init(), Publication.init(), SocialAccount.init(), AdAccount.init(), AdCampaign.init()]);
  await (await getRedisClient()).flushdb();
  meta.install();
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  owner = await signUp('owner');
  stranger = await signUp('stranger');
});

beforeEach(async () => {
  meta.reset();
  await Promise.all([Comment, Metric, Publication, SocialAccount, AdAccount, AdCampaign].map((model) => (model as typeof Comment).deleteMany({})));
  await (await getRedisClient()).flushdb();
  accounts.facebook = await connect('facebook');
  accounts.instagram = await connect('instagram');
});

after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Comments ---------------------------------------------------------------

test('comments show author, time, replies and whether a reply is possible, on both platforms', async () => {
  meta.comments = [
    { id: 'c2', text: 'Newer', author: 'Bola', at: '2026-12-02T10:00:00+0000', canComment: false, hidden: true },
    { id: 'c1', text: 'Older', author: 'Ada', at: '2026-12-01T10:00:00+0000', replies: [{ id: 'r1', text: 'Thanks', author: 'My page', at: '2026-12-01T11:00:00+0000' }] },
  ];
  for (const platform of ['facebook', 'instagram'] as const) {
    await Comment.deleteMany({});
    const { status, body } = await list((await published(platform)).id, platform);
    assert.equal(status, 200, platform);
    assert.deepEqual(body.data.map((c: any) => [c.message, c.authorName, c.canReply]), [['Newer', 'Bola', false], ['Older', 'Ada', true]], platform);
    assert.deepEqual(body.data[1].replies.map((r: any) => [r.message, r.authorName, r.canReply, r.parentComment]), [['Thanks', 'My page', false, body.data[1].id]]);
    assert.equal(body.pagination.total, 2, 'replies are not counted as comments');
  }
});

test('a comment without text does not break the list', async () => {
  meta.comments = [{ id: 'sticker', author: 'Ada' }, { id: 'c1', text: 'Hello' }];
  const { status, body } = await list((await published()).id);
  assert.equal(status, 200);
  assert.deepEqual(body.data.map((c: any) => c.message).sort(), ['', 'Hello']);
});

test('long lists are read completely and paged without reading Meta again', async () => {
  meta.comments = Array.from({ length: 230 }, (_, n) => ({ id: `c${n}`, text: `Comment ${n}`, at: new Date(Date.now() - n * 1_000).toISOString() }));
  const { id } = await published();
  const first = await list(id, 'facebook', { limit: '100' });
  assert.deepEqual(first.body.pagination, { page: 1, limit: 100, total: 230, totalPages: 3 });
  const reads = meta.calls.length;
  assert.equal(reads, 3);
  const last = await list(id, 'facebook', { limit: '100', page: '3' });
  assert.equal(last.body.data.at(-1).message, 'Comment 229');
  assert.equal(meta.calls.length, reads);
});

test('a comment removed on the platform disappears, but not when the read was incomplete', async () => {
  const { id, content } = await published();
  meta.comments = [{ id: 'keep', text: 'Keep' }, { id: 'gone', text: 'Gone' }];
  await list(id);
  const age = () => Comment.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - HOUR) } });
  await age();

  meta.failure = { status: 500, code: 2 };
  assert.equal((await list(id)).status, 502);
  assert.equal(await Comment.countDocuments({ status: 'active' }), 2, 'a failure removes nothing');
  meta.failure = undefined;

  meta.comments = Array.from({ length: 1_050 }, (_, n) => ({ id: `many${n}`, text: 'x' }));
  await syncComments(content, workspace(), 'facebook');
  assert.equal((await Comment.findOne({ platformCommentId: 'gone' }))?.status, 'active', 'the list was cut off');

  meta.comments = [{ id: 'keep', text: 'Keep' }];
  await age();
  assert.deepEqual((await list(id)).body.data.map((c: any) => c.message), ['Keep']);
  meta.comments = [{ id: 'keep', text: 'Keep' }, { id: 'gone', text: 'Back' }];
  assert.equal((await list(id)).body.pagination.total, 2, 'it can come back');
});

test('simultaneous reads store each comment once', async () => {
  meta.comments = Array.from({ length: 20 }, (_, n) => ({ id: `c${n}`, text: 'x' }));
  const { id } = await published();
  const results = await Promise.all(Array.from({ length: 6 }, () => list(id)));
  assert.deepEqual(results.map(({ status }) => status), Array(6).fill(200));
  assert.equal(await Comment.countDocuments({}), 20);
});

test('a reply is sent once and shown under its comment at once', async () => {
  for (const platform of ['facebook', 'instagram'] as const) {
    meta.reset();
    await Comment.deleteMany({});
    meta.comments = [{ id: 'c1', text: 'Price?' }];
    const { id } = await published(platform);
    const commentId = (await list(id, platform)).body.data[0].id;
    const sent = await reply(id, commentId, '  10,000  ');
    assert.equal(sent.status, 201);
    assert.deepEqual(meta.sentReplies, [{ to: 'c1', text: '10,000' }]);
    // Meta does not list it yet
    const [comment] = (await list(id, platform)).body.data;
    assert.deepEqual(comment.replies.map((r: any) => [r.message, r.authorName]), [['10,000', `My ${platform}`]]);
  }
});

test('a reply that a sync stored first is still a success', async () => {
  meta.comments = [{ id: 'c1', text: 'Hi' }];
  const { id, content, publication } = await published();
  const commentId = (await list(id)).body.data[0].id;
  // The next reply gets this ID
  const probe = await reply(id, commentId, 'First');
  const next = `reply_${Number(probe.body.data.platformCommentId.split('_')[1]) + 1}`;
  await Comment.create({ workspace: owner.workspaceId, content, publication, socialAccount: accounts.facebook, platform: 'facebook', platformCommentId: next, message: 'Second' });
  assert.equal((await reply(id, commentId, 'Second')).status, 201);
  assert.equal(await Comment.countDocuments({ platformCommentId: next }), 1);
});

test('an unconfirmed reply tells the user to look first, and is not called a success', async () => {
  meta.comments = [{ id: 'c1', text: 'Hi' }];
  const { id } = await published();
  const commentId = (await list(id)).body.data[0].id;
  meta.failure = { status: 500, code: 2, takesEffect: true };
  const result = await reply(id, commentId, 'Thanks');
  assert.equal(result.status, 502);
  assert.match(result.body.error.message, /Check the platform before you try again/);
  assert.equal(meta.sentReplies.length, 1, 'nothing repeats it');
});

test('replies stay inside the workspace, the post and what Meta allows', async () => {
  meta.comments = [{ id: 'open', text: 'Open' }, { id: 'closed', text: 'Closed', canComment: false }];
  const { id } = await published();
  const other = await published();
  const { data } = (await list(id)).body;
  const byText = (text: string) => data.find((c: any) => c.message === text).id;
  assert.equal((await reply(id, byText('Open'), 'x', stranger.token)).status, 404);
  assert.equal((await reply(other.id, byText('Open'), 'x')).status, 404, 'the comment belongs to another post');
  assert.equal((await reply(id, byText('Closed'), 'x')).status, 409);
  assert.equal((await list(id, 'facebook', {}, stranger.token)).status, 404);
  assert.equal(meta.sentReplies.length, 0);
});

// --- Insights ---------------------------------------------------------------

test('insights use names Meta knows and leave out what it does not report', async () => {
  meta.metrics = { post_media_view: 120, post_clicks: 0, post_reactions_by_type_total: { like: 4, love: 2 } };
  const facebook = await insights((await published()).id);
  assert.equal(facebook.status, 200);
  assert.deepEqual(Object.fromEntries(facebook.body.data.map((m: any) => [m.name, m.value])), {
    post_media_view: 120, post_clicks: 0, post_reactions_by_type_total: 6,
  }, 'zero is shown, a missing metric is not');

  meta.metrics = { views: 50, viewers: 40, likes: 3, saved: 1, shares: 'soon', comments: null };
  const instagram = await insights((await published('instagram')).id, 'instagram');
  assert.deepEqual(instagram.body.data.map((m: any) => m.name).sort(), ['likes', 'saved', 'viewers', 'views']);
  for (const metrics of Object.values(POST_METRICS)) assert.equal(new Set(metrics.map(({ label }) => label)).size, metrics.length);
});

test('a daily count never replaces the total of a post', async () => {
  meta.metrics = { post_media_view: 5, post_total_media_view_unique: 2 };
  const { id } = await published();
  const { body } = await insights(id);
  assert.deepEqual(body.data.map((m: any) => [m.name, m.period, m.value]), [
    ['post_media_view', 'lifetime', 5], ['post_total_media_view_unique', 'lifetime', 2],
  ]);
  const summary = await call('getMetricsSummary', { token: owner.token });
  assert.equal(summary.body.data.find((m: any) => m.name === 'post_total_media_view_unique').value, 2);
});

test('one retired metric does not hide the others', async () => {
  meta.metrics = { views: 50, viewers: 40, likes: 3 };
  meta.retired.add('viewers');
  const result = await insights((await published('instagram')).id, 'instagram');
  assert.deepEqual(result.body.data.map((m: any) => m.name).sort(), ['likes', 'views']);

  meta.failure = { status: 400, code: 100 };
  assert.equal((await insights((await published()).id)).status, 400, 'if all are refused, that is an error');
});

test('viewing a post often stores one reading per hour, and totals use the newest', async () => {
  const [one, two] = [await published(), await published()];
  for (const value of [10, 15, 20]) {
    meta.metrics = { post_media_view: value };
    await Promise.all([insights(one.id), insights(one.id)]);
  }
  assert.equal(await Metric.countDocuments({}), 1);
  meta.metrics = { post_media_view: 5 };
  await insights(two.id);
  const base = { workspace: owner.workspaceId, content: one.content, publication: one.publication, socialAccount: accounts.facebook, platform: 'facebook' as const, period: 'lifetime', measuredAt: new Date(Date.now() - 5 * HOUR) };
  await Metric.create([{ ...base, name: 'post_media_view', sourceMetric: 'post_media_view', value: 900 }, { ...base, name: 'post_engagements', sourceMetric: 'post_engagements', value: 7 }]);

  const summary = await call('getMetricsSummary', { token: owner.token });
  assert.deepEqual(summary.body.data.map(({ platform, name, value, posts }: any) => [platform, name, value, posts]), [['facebook', 'post_media_view', 25, 2]]);
  assert.deepEqual((await call('getMetricsSummary', { token: owner.token, query: { platform: 'instagram' } })).body.data, []);
  assert.deepEqual((await call('getMetricsSummary', { token: stranger.token })).body.data, []);
});

// --- Failures and accounts ---------------------------------------------------

test('Meta failures have their own meaning, and never sign the user out', async () => {
  const { id } = await published();
  const cases: Array<[http: number, code: number, status: number]> = [
    [400, 4, 429], [429, 0, 429], [403, 200, 403], [500, 2, 502], [400, 100, 400], [401, 190, 409],
  ];
  for (const [http, code, status] of cases) {
    await SocialAccount.updateMany({}, { $set: { status: 'connected' } });
    meta.failure = { status: http, code };
    const result = await list(id);
    assert.equal(result.status, status, `${http}/${code}`);
    assert.ok(!result.text.includes('provider-detail'));
  }
  assert.equal((await SocialAccount.findById(accounts.facebook))?.status, 'expired', 'a refused token needs reconnecting');
  meta.failure = undefined;
  meta.calls = [];
  assert.equal((await list(id)).status, 409);
  assert.equal(meta.calls.length, 0);
});

test('older posts work again after the account is disconnected and reconnected', async () => {
  const { id, publication } = await published('facebook', HOUR, { platformAccountId: undefined });
  meta.comments = [{ id: 'c1', text: 'Hi' }];
  assert.equal((await list(id)).status, 200);
  assert.equal((await Publication.findById(publication))?.platformAccountId, 'facebook-account', 'remembered for later');

  await call('disconnectSocialAccount', { token: owner.token, params: { accountId: accounts.facebook } });
  assert.equal((await list(id)).status, 409);
  const reconnected = await connect('facebook');
  assert.notEqual(reconnected, accounts.facebook);
  assert.equal((await list(id)).status, 200);
});

// --- Collection ---------------------------------------------------------------

test('posts are read less often as they age, and never after 30 days', async () => {
  assert.deepEqual([1, 30, 24 * 8].map((hours) => syncIntervalMs(hours * HOUR) / HOUR), [1, 6, 24]);
  await published('facebook', 60_000);
  await published('facebook', 31 * 24 * HOUR);
  const due = await published('facebook', 2 * HOUR);
  assert.equal(await syncDueEngagement(), 1);
  assert.equal(await syncDueEngagement(), 0, 'not again until the hour has passed');
  const next = (await Publication.findById(due.publication))!.nextSyncAt!;
  assert.ok(Math.abs(next.getTime() - Date.now() - HOUR) < 5_000);
  assert.equal(await syncDueEngagement(new Date(Date.now() + HOUR + 1_000)), 2, 'by then the newest post is due as well');
});

test('several servers queue a post once, and a disconnected account gets nothing', async () => {
  await published('facebook', 2 * HOUR);
  const passes = await Promise.all([1, 2, 3, 4].map(() => syncDueEngagement()));
  assert.equal(passes.reduce((sum, count) => sum + count, 0), 1);

  await SocialAccount.deleteOne({ _id: accounts.instagram });
  await published('instagram', 2 * HOUR);
  assert.equal(await syncDueEngagement(), 0);
  assert.equal((await initCommentSyncQueue().getJobCounts('waiting')).waiting, 1);
});

test('while Redis is unavailable nothing is skipped', async () => {
  const { publication } = await published('facebook', 2 * HOUR);
  const queue = initCommentSyncQueue();
  const realAdd = queue.add;
  queue.add = (async () => { throw new Error('Redis is down'); }) as typeof queue.add;
  try {
    await assert.rejects(syncDueEngagement());
  } finally {
    queue.add = realAdd;
  }
  assert.equal((await Publication.findById(publication))?.nextSyncAt, undefined);
  assert.equal(await syncDueEngagement(), 1);
});

test('the workers store comments and insights, and remove the old endless jobs', async () => {
  await initCommentSyncQueue().add('sync-facebook-comments', {} as never, { repeat: { pattern: '*/15 * * * *' }, jobId: 'old' });
  meta.comments = [{ id: 'c1', text: 'Collected' }];
  meta.metrics = { post_media_view: 9 };
  await published('facebook', 2 * HOUR);
  await syncDueEngagement();
  initCommentSyncWorker();
  initAnalyticsSyncWorker();
  const until = async (check: () => Promise<boolean>, what: string) => {
    for (const end = Date.now() + 8_000; !(await check()); ) {
      assert.ok(Date.now() < end, `Timed out waiting: ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  };
  await until(async () => (await Comment.countDocuments({ message: 'Collected' })) === 1, 'comments');
  await until(async () => (await Metric.countDocuments({ value: 9 })) === 1, 'insights');
  await until(async () => (await initCommentSyncQueue().getRepeatableJobs()).length === 0, 'old jobs removed');

  const gone = { contentId: new Types.ObjectId().toString(), workspaceId: owner.workspaceId, platform: 'facebook' as const };
  const job = await initAnalyticsSyncQueue().add('sync-insights', gone);
  await until(async () => (await job.getState()) === 'completed', 'a deleted post is not a failed job');
});

// --- Ads --------------------------------------------------------------------

const connectAds = (extra: object = {}) =>
  createAdAccount(owner.workspaceId, { adAccountId: 'act_1', accountName: 'Ads', userAccessToken: 'secret-ads-token', ...extra });

test('all campaigns are read, and results carry the currency of the account', async () => {
  const { id: adAccountId } = await connectAds();
  meta.campaigns = Array.from({ length: 130 }, (_, n) => ({ id: `m${n}`, name: `Campaign ${n}`, status: 'ACTIVE' }));
  const synced = await call('syncCampaigns', { token: owner.token, body: { adAccountId } });
  assert.equal(synced.body.data.syncedCount, 130);
  await call('syncCampaigns', { token: owner.token, body: { adAccountId } });
  const listed = await call('listCampaigns', { token: owner.token, query: { adAccountId } });
  assert.equal(listed.body.pagination.total, 130);

  const read = () => call('getCampaignInsights', { token: owner.token, params: { id: listed.body.data[0].id }, query: { dateStart: '2026-12-01', dateStop: '2026-12-07' } });
  meta.campaignResult = { impressions: '0', spend: '1250.50' };
  const { impressions, clicks, spend, currency } = (await read()).body.data;
  assert.deepEqual({ impressions, clicks, spend, currency }, { impressions: 0, clicks: null, spend: 1250.5, currency: 'NGN' });
  assert.equal((await call('listAdAccounts', { token: owner.token })).body.data[0].currency, 'NGN');
  meta.campaignResult = undefined;
  assert.equal((await read()).body.data.spend, null, 'no data is not zero');
});

test('another workspace cannot read or sync ads', async () => {
  const { id: adAccountId } = await connectAds();
  meta.campaigns = [{ id: 'm1', name: 'Private', status: 'ACTIVE' }];
  await call('syncCampaigns', { token: owner.token, body: { adAccountId } });
  const id = (await call('listCampaigns', { token: owner.token })).body.data[0].id;
  const reads = meta.calls.length;
  const { token } = stranger;
  assert.deepEqual((await call('listCampaigns', { token })).body.data, []);
  assert.equal((await call('listCampaigns', { token, query: { adAccountId } })).status, 404);
  assert.equal((await call('syncCampaigns', { token, body: { adAccountId } })).status, 404);
  assert.equal((await call('getCampaignInsights', { token, params: { id }, query: { dateStart: '2026-12-01', dateStop: '2026-12-02' } })).status, 404);
  assert.equal(meta.calls.length, reads, 'nothing was asked of Meta');
});

test('an ad account that expired says so, and disconnecting forgets its token', async () => {
  const { id: adAccountId } = await connectAds({ tokenExpiresAt: new Date(Date.now() - 1_000) });
  const statusOf = async () => (await call('listAdAccounts', { token: owner.token })).body.data[0].status;
  assert.equal(await statusOf(), 'expired');
  assert.equal((await call('syncCampaigns', { token: owner.token, body: { adAccountId } })).status, 409);
  assert.equal(meta.calls.length, 0);

  await connectAds({ tokenExpiresAt: new Date(Date.now() + HOUR) });
  assert.equal(await statusOf(), 'connected');
  meta.failure = { status: 400, code: 190 };
  assert.equal((await call('syncCampaigns', { token: owner.token, body: { adAccountId } })).status, 409);
  assert.equal(await statusOf(), 'expired');

  await call('disconnectAdAccount', { token: owner.token, params: { id: adAccountId } });
  assert.equal(await statusOf(), 'disconnected');
  const stored = await AdAccount.findById(adAccountId).select('+encryptedAccessToken').lean();
  assert.equal(stored?.encryptedAccessToken, undefined);
  meta.failure = undefined;
  await connectAds();
  assert.equal((await call('syncCampaigns', { token: owner.token, body: { adAccountId } })).status, 200);
});
