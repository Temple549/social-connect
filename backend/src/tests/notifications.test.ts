/**
 * Notifications are read from posts and accounts, so these tests make things happen with the real
 * publishing code and look at what the user is told. Only Meta is replaced.
 */
import './support/own-redis-db-notifications';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import cloudinary from '../config/cloudinary';
import { publishingConfig } from '../config/publishing';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import { MAX_NOTIFICATIONS, type Notification, type Notifications, type Platform } from '../contracts';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { PublicationAttempt } from '../models/PublicationAttempt';
import { SocialAccount } from '../models/SocialAccount';
import { User } from '../models/User';
import { closeAllQueues } from '../queues/queue-factory';
import { checkDueAccounts } from '../services/account-check.service';
import { createSocialAccount, verifySocialAccount } from '../services/meta.service';
import { reconcilePublication, runPublication } from '../services/publication-orchestrator.service';
import { recoverPublications } from '../services/publication-recovery.service';
import type { StoredPublication } from '../services/PublicationService';
import { createContractClient } from './support/contract-client';
import { FakePublishing } from './support/fake-publishing';
import { connectTestDatabase } from './support/test-environment';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const meta = new FakePublishing();
/** What Meta says when asked about a token, and how often it was asked. */
let tokenAnswer: () => Response | Promise<Response>;
let asked = 0;
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Person { token: string; userId: string; workspaceId: string; accounts: Record<Platform, string> }
let owner: Person;
let stranger: Person;

const about = (isValid: boolean, extra: object = {}) => () =>
  new Response(JSON.stringify({ data: { app_id: process.env.META_APP_ID, is_valid: isValid, expires_at: 0, scopes: ['pages_manage_posts'], ...extra } }));

const connect = (person: Pick<Person, 'workspaceId'>, platform: Platform, label: string) =>
  createSocialAccount(person.workspaceId, {
    platform, platformAccountId: `${platform}-${label}`, accountName: `${label} on ${platform}`, pageId: `page-${label}`,
    pageAccessToken: 'secret-token', instagramAccount: null,
  } as Parameters<typeof createSocialAccount>[1]);

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'N', lastName: 'T', workspaceName: label },
  });
  const person = { token: body.data.accessToken, userId: body.data.user.id, workspaceId: body.data.workspace.id };
  return { ...person, accounts: { facebook: (await connect(person, 'facebook', label)).id, instagram: (await connect(person, 'instagram', label)).id } };
}

async function post(caption: string, platforms: Platform[] = ['facebook'], scheduledAt = 'now', person = owner): Promise<string> {
  const { body } = await call('createContent', { token: person.token, body: { caption } });
  const id: string = body.data.id;
  if (platforms.includes('instagram')) {
    await Media.create({
      workspace: person.workspaceId, content: id, uploadedBy: person.userId, type: 'image',
      url: 'https://cdn.example/a.jpg', publicId: `asset-${id}`, fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1,
    });
  }
  const answer = await schedule(id, platforms, scheduledAt, person);
  assert.equal(answer.status, 200, answer.text);
  return id;
}
const schedule = (id: string, platforms: Platform[] = ['facebook'], scheduledAt = 'now', person = owner) =>
  call('scheduleContent', {
    token: person.token, params: { id },
    body: { scheduledAt, targets: platforms.map((platform) => ({ platform, socialAccountId: person.accounts[platform] })) },
  });
const publicationOf = async (id: string, platform: Platform = 'facebook') =>
  (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
async function run(id: string, platform: Platform = 'facebook') {
  const publication = await publicationOf(id, platform);
  return runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
}
async function checkAgain(id: string) {
  const { _id } = await publicationOf(id);
  await Publication.updateOne({ _id }, { $set: { leaseExpiresAt: new Date(0) } });
  return reconcilePublication(_id);
}
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const refuse = (times = 1) => { for (let i = 0; i < times; i += 1) meta.submitReplies.push({ reply: FakePublishing.error(400, 100), takesEffect: false }); };

async function bell(person = owner): Promise<Notifications> {
  const answer = await call('getNotifications', { token: person.token });
  assert.equal(answer.status, 200, answer.text);
  return answer.body.data;
}
/** Open the list, as the app does: everything shown until now was seen. */
async function open(person = owner): Promise<Notifications> {
  const shown = await bell(person);
  const upTo = [...shown.needsYou, ...shown.published].map(({ at }) => at).sort().at(-1);
  if (!upTo) return shown;
  return (await call('markNotificationsSeen', { token: person.token, body: { upTo } })).body.data;
}
const brief = ({ kind, platforms, caption, accountName, isNew }: Notification) => [kind, platforms.join('+'), caption ?? accountName, isNew];

before(async () => {
  Object.assign(publishingConfig, { containerPollMs: 5 });
  await connectTestDatabase('socialconnect_notifications_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Content, SocialAccount, PublicationAttempt, User].map((model) => (model as typeof Content).createCollection()));
  await Publication.createIndexes();
  await (await getRedisClient()).flushdb();
  cloudinary.uploader.destroy = (async () => ({ result: 'ok' })) as unknown as typeof cloudinary.uploader.destroy;
  meta.install();
  const publishing = global.fetch;
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!url.pathname.endsWith('/debug_token')) return publishing(input, init);
    asked += 1;
    return tokenAnswer();
  }) as typeof fetch;
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  owner = await signUp('owner');
  stranger = await signUp('stranger');
});

beforeEach(async () => {
  meta.reset();
  asked = 0;
  tokenAnswer = about(true);
  await Promise.all([Publication.deleteMany({}), PublicationAttempt.deleteMany({}), Content.deleteMany({}), Media.deleteMany({})]);
  await SocialAccount.updateMany(
    {},
    { $set: { status: 'connected', lastCheckedAt: new Date() }, $unset: { problemSince: 1, nextCheckAt: 1, tokenExpiresAt: 1, dataAccessExpiresAt: 1 } }
  );
  await User.updateMany({}, { $unset: { notificationsSeenAt: 1 } });
  await (await getRedisClient()).flushdb();
});

after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Posts -------------------------------------------------------------------

test('nothing happened: the bell is empty', async () => {
  await post('Still waiting', ['facebook'], inHours(5));
  assert.deepEqual(await bell(), { needsYou: [], published: [], newCount: 0, complete: true });
});

test('a published post is news, a failed one needs the user and says why', async () => {
  await run(await post('Good'));
  const bad = await post('Bad');
  refuse();
  assert.equal(await run(bad), 'failed');
  const { needsYou, published, newCount } = await bell();
  assert.deepEqual(published.map(brief), [['post_published', 'facebook', 'Good', true]]);
  assert.deepEqual(needsYou.map(brief), [['post_failed', 'facebook', 'Bad', true]]);
  assert.equal(needsYou[0].contentId, bad);
  assert.equal(needsYou[0].reason, (await publicationOf(bad)).error?.message);
  assert.ok(!JSON.stringify(needsYou).includes('provider-detail'));
  assert.equal(newCount, 2);
});

test('the same result on both platforms is one line, different results are two', async () => {
  const both = await post('Both', ['facebook', 'instagram']);
  await run(both);
  await run(both, 'instagram');
  assert.deepEqual((await bell()).published.map(brief), [['post_published', 'facebook+instagram', 'Both', true]]);

  const half = await post('Half', ['facebook', 'instagram']);
  refuse();
  await run(half);
  await run(half, 'instagram');
  const { needsYou, published, newCount } = await bell();
  assert.deepEqual(needsYou.map(brief), [['post_failed', 'facebook', 'Half', true]]);
  assert.deepEqual(published.map(brief)[0], ['post_published', 'instagram', 'Half', true]);
  assert.equal(newCount, 3);
});

test('a post that is tried again automatically is not news yet', async () => {
  const id = await post('Again');
  meta.submitReplies = [{ reply: FakePublishing.error(429, 4), takesEffect: false }];
  assert.equal(await run(id), 'retry');
  assert.equal((await bell()).newCount, 0);
  await Publication.updateOne({ content: id }, { $set: { dueAt: new Date() } });
  assert.equal(await run(id), 'published');
  assert.deepEqual((await bell()).published.map(brief), [['post_published', 'facebook', 'Again', true]]);
});

test('a post confirmed late is new, although it is dated before the user last looked', async () => {
  await run(await post('Earlier'));
  const id = await post('Slow answer');
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: true }];
  assert.equal(await run(id), 'checking');
  assert.equal((await open()).newCount, 0);
  assert.equal((await call('markNotificationsSeen', { token: owner.token, body: { upTo: new Date().toISOString() } })).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(await checkAgain(id), 'published');
  const { published, newCount } = await bell();
  assert.deepEqual([brief(published[0]), newCount], [['post_published', 'facebook', 'Slow answer', true], 1]);
  const { publishedAt } = await publicationOf(id);
  const seenAt = (await User.findById(owner.userId))!.notificationsSeenAt!;
  assert.ok(publishedAt! < seenAt, 'its own date would have hidden it');
});

test('an unclear post asks the user, and the own answer is not news', async () => {
  const id = await post('Unclear');
  meta.feedUnavailable = true;
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: false }];
  await run(id);
  assert.equal((await bell()).newCount, 0, 'still being checked');
  let result: string | undefined;
  for (let i = 0; i < 5 && result !== 'needs_review'; i += 1) result = await checkAgain(id);
  assert.equal(result, 'needs_review');
  assert.deepEqual((await bell()).needsYou.map(brief), [['post_unclear', 'facebook', 'Unclear', true]]);
  await open();
  const { _id } = await publicationOf(id);
  await call('resolvePublication', { token: owner.token, params: { id: _id.toString() }, body: { outcome: 'not_published' } });
  const after = await bell();
  assert.deepEqual([after.needsYou.map(brief), after.newCount], [[['post_failed', 'facebook', 'Unclear', false]], 0]);
});

test('a post that missed its time is reported', async () => {
  const id = await post('Missed', ['facebook'], inHours(1));
  await Publication.updateOne({ content: id }, { $set: { dueAt: new Date(Date.now() - 2 * HOUR) } });
  await recoverPublications();
  const { needsYou } = await bell();
  assert.deepEqual(needsYou.map(brief), [['post_failed', 'facebook', 'Missed', true]]);
  assert.match(needsYou[0].reason!, /scheduled time passed/);
});

test('a solved problem leaves by itself', async () => {
  const [again, gone] = [await post('Rescheduled'), await post('Deleted')];
  refuse(2);
  await run(again);
  await run(gone);
  assert.equal((await bell()).needsYou.length, 2);
  await schedule(again, ['facebook'], inHours(3));
  assert.equal((await call('deleteContent', { token: owner.token, params: { id: gone } })).status, 200);
  assert.deepEqual((await bell()).needsYou, []);
  assert.equal((await publicationOf(again)).settledAt, undefined);
});

test('old news goes, old problems stay', async () => {
  const [good, bad] = [await post('Old news'), await post('Old problem')];
  await run(good);
  refuse();
  await run(bad);
  await Publication.updateMany({}, { $set: { settledAt: new Date(Date.now() - 31 * DAY) } });
  const { needsYou, published } = await bell();
  assert.deepEqual([needsYou.length, published.length], [1, 0]);
});

// --- Seen ----------------------------------------------------------------------

test('opening the list covers what was shown and nothing that comes later', async () => {
  await run(await post('First'));
  const shown = await bell();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await run(await post('Arrives while the list opens'));
  const seen = await call('markNotificationsSeen', { token: owner.token, body: { upTo: shown.published[0].at } });
  assert.deepEqual(seen.body.data.published.map(brief), [
    ['post_published', 'facebook', 'Arrives while the list opens', true],
    ['post_published', 'facebook', 'First', false],
  ]);
  assert.equal((await open()).newCount, 0);
  // An old tab must not make things new again, and a wrong clock must not hide the future
  await call('markNotificationsSeen', { token: owner.token, body: { upTo: shown.published[0].at } });
  assert.equal((await bell()).newCount, 0);
  await call('markNotificationsSeen', { token: owner.token, body: { upTo: inHours(500) } });
  await new Promise((resolve) => setTimeout(resolve, 15));
  await run(await post('After that'));
  assert.equal((await bell()).newCount, 1);
  assert.equal((await call('markNotificationsSeen', { token: owner.token, body: { upTo: 'yesterday' } })).status, 400);
});

test('another workspace sees nothing of this one', async () => {
  const id = await post('Private');
  refuse();
  await run(id);
  await SocialAccount.updateOne({ _id: owner.accounts.facebook }, { $set: { status: 'expired', problemSince: new Date() } });
  await run(await post('Theirs', ['facebook'], 'now', stranger));
  assert.equal((await bell(stranger)).newCount, 1);
  await open(stranger);
  assert.equal((await bell()).newCount, 2, 'and what they have seen changes nothing here');
});

test('many lines: problems are not pushed out by news, and leaving some out is admitted', async () => {
  const make = async (count: number, status: 'failed' | 'published', from: number) => {
    const contents = Array.from({ length: count }, () => ({ _id: new Types.ObjectId(), workspace: owner.workspaceId, createdBy: owner.userId, caption: '🎉'.repeat(200), status }));
    await Content.insertMany(contents);
    await Publication.insertMany(contents.map(({ _id }, number) => ({
      workspace: owner.workspaceId, content: _id, socialAccount: owner.accounts.facebook, platform: 'facebook', status,
      operationId: `${status}-${number}`, settledAt: new Date(from + number), ...(status === 'failed' ? { error: { message: 'No.', code: 'X' } } : {}),
    })));
  };
  await make(1, 'failed', Date.now() - DAY);
  await make(MAX_NOTIFICATIONS + 1, 'published', Date.now() - HOUR);
  const { needsYou, published, complete } = await bell();
  assert.deepEqual([needsYou.length, published.length, complete], [1, MAX_NOTIFICATIONS, false]);
  assert.equal(needsYou[0].caption, '🎉'.repeat(140));
  const plan = await Publication.find({ workspace: new Types.ObjectId(owner.workspaceId), status: { $in: ['failed', 'needs_review'] }, settledAt: { $exists: true } })
    .sort({ settledAt: -1, _id: -1 }).explain('queryPlanner');
  assert.match(JSON.stringify(plan), /workspace_1_status_1_settledAt_-1/);
});

// --- Accounts --------------------------------------------------------------------

test('an account that stops while publishing is reported with the posts that wait for it, until it is reconnected', async () => {
  const id = await post('Refused');
  await post('Waits', ['facebook'], inHours(5));
  await post('Waits too', ['facebook'], inHours(6));
  meta.submitReplies = [{ reply: FakePublishing.error(400, 190), takesEffect: false }];
  await run(id);
  const { needsYou } = await bell();
  assert.deepEqual(needsYou.map(({ kind }) => kind).sort(), ['account_ended', 'post_failed']);
  const line = needsYou.find(({ kind }) => kind === 'account_ended')!;
  assert.deepEqual([line.accountName, line.platforms, line.waitingPosts, line.contentId], ['owner on facebook', ['facebook'], 2, null]);
  await open();
  tokenAnswer = about(false);
  await verifySocialAccount(owner.accounts.facebook, owner.workspaceId);
  assert.equal((await bell()).newCount, 0, 'checking by hand does not report the same problem again');
  await connect(owner, 'facebook', 'owner');
  assert.deepEqual((await bell()).needsYou.map(({ kind }) => kind), ['post_failed']);
  assert.equal((await SocialAccount.findById(owner.accounts.facebook))?.problemSince, undefined);
});

test('access that ends soon is announced a week before, and reported when it has ended', async () => {
  const end = (days: number, field = 'dataAccessExpiresAt') =>
    SocialAccount.updateOne({ _id: owner.accounts.instagram }, { $set: { [field]: new Date(Date.now() + days * DAY) } });
  await end(7.1);
  assert.deepEqual((await bell()).needsYou, []);
  await end(6.9);
  const [line] = (await bell()).needsYou;
  assert.deepEqual(brief(line), ['account_ending', 'instagram', 'owner on instagram', true]);
  assert.ok(Math.abs(Date.parse(line.endsAt!) - Date.now() - 6.9 * DAY) < 60_000);
  await open();
  assert.equal((await bell()).newCount, 0);
  await end(-0.01, 'tokenExpiresAt');
  assert.deepEqual((await bell()).needsYou.map(brief), [['account_ended', 'instagram', 'owner on instagram', true]]);
});

test('the daily check finds an account whose access was withdrawn, before a post fails', async () => {
  await SocialAccount.updateMany({}, { $set: { lastCheckedAt: new Date(Date.now() - 25 * HOUR) } });
  await SocialAccount.updateOne({ _id: stranger.accounts.instagram }, { $set: { status: 'expired' } });
  await SocialAccount.updateOne({ _id: stranger.accounts.facebook }, { $set: { lastCheckedAt: new Date() } });
  await post('Waits', ['facebook'], inHours(5));
  tokenAnswer = about(false);
  assert.deepEqual(await checkDueAccounts(), { checked: 2, ended: 2 });
  assert.equal(asked, 2, 'ended accounts and those checked today are left alone');
  const { needsYou } = await bell();
  assert.deepEqual(needsYou.map(({ kind, waitingPosts }) => [kind, waitingPosts]).sort(), [['account_ended', 0], ['account_ended', 1]]);
  assert.equal(meta.submissions, 0, 'it only reads');
});

test('each account is asked about once a day, by one server', async () => {
  await SocialAccount.updateMany({}, { $set: { lastCheckedAt: new Date(Date.now() - 25 * HOUR) } });
  const passes = await Promise.all([checkDueAccounts(), checkDueAccounts(), checkDueAccounts()]);
  assert.equal(asked, 4);
  assert.equal(passes.reduce((sum, { checked }) => sum + checked, 0), 4);
  await checkDueAccounts(new Date(Date.now() + 23 * HOUR));
  assert.equal(asked, 4);
  await checkDueAccounts(new Date(Date.now() + 25 * HOUR));
  assert.equal(asked, 8);
  assert.deepEqual((await bell()).needsYou, []);
});

test('when Meta does not answer, no account is reported, and it is asked again after an hour', async () => {
  await SocialAccount.updateMany({ workspace: owner.workspaceId }, { $set: { lastCheckedAt: new Date(Date.now() - 25 * HOUR) } });
  for (const failure of [() => FakePublishing.error(500, 2), () => Promise.reject(FakePublishing.networkError('ECONNRESET')), () => new Response('<html>')]) {
    tokenAnswer = failure as () => Response;
    await SocialAccount.updateMany({ workspace: owner.workspaceId }, { $unset: { nextCheckAt: 1 } });
    const before = asked;
    assert.deepEqual(await checkDueAccounts(), { checked: 0, ended: 0 });
    assert.equal(asked - before, 2);
    assert.deepEqual((await bell()).needsYou, []);
    await checkDueAccounts(new Date(Date.now() + 0.9 * HOUR));
    assert.equal(asked - before, 2);
    await checkDueAccounts(new Date(Date.now() + 1.1 * HOUR));
    assert.equal(asked - before, 4);
  }
});

test('disconnecting an account ends its line', async () => {
  const extra = await connect(owner, 'facebook', 'extra');
  await SocialAccount.updateOne({ _id: extra.id }, { $set: { status: 'error', problemSince: new Date() } });
  assert.equal((await bell()).needsYou.length, 1);
  assert.equal((await call('disconnectSocialAccount', { token: owner.token, params: { accountId: extra.id } })).status, 200);
  assert.deepEqual((await bell()).needsYou, []);
});
