/**
 * Publishing against the real API, MongoDB, Redis and queue worker. Only Meta and
 * Cloudinary are replaced. The question behind every test: how often was it sent?
 */
import './support/own-redis-db';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import type { Server } from 'node:http';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import cloudinary from '../config/cloudinary';
import { publishingConfig } from '../config/publishing';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import type { Platform } from '../contracts';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { PublicationAttempt } from '../models/PublicationAttempt';
import { SocialAccount } from '../models/SocialAccount';
import { initCommentSyncQueue } from '../queues/comment-sync.queue';
import { closeAllQueues } from '../queues/queue-factory';
import { initScheduledPublishingQueue, initScheduledPublishingWorker } from '../queues/scheduled-publishing.queue';
import { createSocialAccount } from '../services/meta.service';
import { reconcilePublication, runPublication } from '../services/publication-orchestrator.service';
import { recoverPublications } from '../services/publication-recovery.service';
import { PublicationService, StoredPublication } from '../services/PublicationService';
import { createContractClient } from './support/contract-client';
import { FakePublishing } from './support/fake-publishing';
import { connectTestDatabase } from './support/test-environment';

const DATABASE = 'socialconnect_publishing_test';
const HOUR = 3_600_000;
const meta = new FakePublishing();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Person { token: string; userId: string; workspaceId: string; accounts: Record<Platform, string> }
let owner: Person;
let stranger: Person;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => Promise<boolean>, what: string, ms = 8_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(`Timed out waiting: ${what}`);
    await pause(40);
  }
}

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'P', lastName: 'T', workspaceName: label },
  });
  const workspaceId = body.data.workspace.id;
  const accounts = {} as Record<Platform, string>;
  for (const platform of ['facebook', 'instagram'] as const) {
    accounts[platform] = (await createSocialAccount(workspaceId, {
      platform, platformAccountId: `${platform}-${label}`, accountName: label, pageId: `page-${label}`,
      pageAccessToken: 'secret-token', instagramAccount: null,
    } as Parameters<typeof createSocialAccount>[1])).id;
  }
  return { token: body.data.accessToken, userId: body.data.user.id, workspaceId, accounts };
}

const target = (platform: Platform, person = owner) => ({ platform, socialAccountId: person.accounts[platform] });

async function draft(caption: string, withImage = false): Promise<string> {
  const { body } = await call('createContent', { token: owner.token, body: { caption } });
  if (withImage) {
    await Media.create({
      workspace: owner.workspaceId, content: body.data.id, uploadedBy: owner.userId, type: 'image',
      url: 'https://cdn.example/a.jpg', publicId: `asset-${body.data.id}`, fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1,
    });
  }
  return body.data.id;
}

const schedule = (id: string, platforms: Platform[] = ['facebook'], scheduledAt: string = 'now', token = owner.token) =>
  call('scheduleContent', { token, params: { id }, body: { scheduledAt, targets: platforms.map((platform) => target(platform)) } });

async function publicationOf(contentId: string, platform: Platform = 'facebook'): Promise<StoredPublication> {
  const found = await Publication.findOne({ content: contentId, platform }).lean<StoredPublication>();
  assert.ok(found);
  return found;
}

/** Schedule a new post for now. No worker runs it until a test does so. */
async function queued(caption: string, platform: Platform = 'facebook'): Promise<StoredPublication> {
  const id = await draft(caption, platform === 'instagram');
  assert.equal((await schedule(id, [platform])).status, 200);
  return publicationOf(id, platform);
}

const run = (publication: StoredPublication) =>
  runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
const reload = async (publication: StoredPublication) =>
  (await Publication.findById(publication._id).lean<StoredPublication>())!;
const contentStatus = async (publication: StoredPublication) => (await Content.findById(publication.content).lean())?.status;
const makeDue = (publication: StoredPublication) =>
  Publication.updateOne({ _id: publication._id }, { $set: { dueAt: new Date() } });
const expireLease = (publication: StoredPublication) =>
  Publication.updateOne({ _id: publication._id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1) } });
async function checkNow(publication: StoredPublication) {
  await expireLease(publication);
  return reconcilePublication(publication._id);
}

before(async () => {
  Object.assign(publishingConfig, { leaseMs: 1_500, heartbeatMs: 300, containerPollMs: 5 });
  await connectTestDatabase(DATABASE);
  await mongoose.connection.dropDatabase();
  await Promise.all([Publication, PublicationAttempt, Content, SocialAccount].map((model) => (model as typeof Content).init()));
  await Publication.createIndexes();
  await (await getRedisClient()).flushdb();
  cloudinary.uploader.destroy = (async () => ({ result: 'ok' })) as unknown as typeof cloudinary.uploader.destroy;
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
  await Promise.all([Publication.deleteMany({}), PublicationAttempt.deleteMany({}), Content.deleteMany({})]);
  await SocialAccount.updateMany({}, { $set: { status: 'connected' } });
});

after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Normal publishing ------------------------------------------------------

test('publishes once, records the attempt and schedules follow-up work', async () => {
  const publication = await queued('Hello');
  assert.equal(await contentStatus(publication), 'queued');
  assert.equal(await run(publication), 'published');

  const saved = await reload(publication);
  assert.equal(saved.status, 'published');
  assert.equal(saved.platformPostId, meta.facebookPosts[0].id);
  assert.equal(saved.leaseOwner, undefined);
  assert.equal(await contentStatus(publication), 'published');
  const attempts = await PublicationAttempt.find({ operationId: publication.operationId }).lean();
  assert.deepEqual(attempts.map(({ number, outcome }) => [number, outcome]), [[1, 'published']]);
  assert.ok(attempts[0].submittedAt && attempts[0].finishedAt);
});

test('a photo post is recorded under its post ID, not its photo ID', async () => {
  const id = await draft('Photo', true);
  await schedule(id);
  await run(await publicationOf(id));
  assert.equal((await publicationOf(id)).platformPostId, meta.facebookPosts[0].id);
});

test('a published post links to the platform, or to nothing when the link is unknown', async () => {
  const linkOf = async (publication: StoredPublication) => {
    const { body } = await call('listPublications', { token: owner.token, params: { contentId: publication.content.toString() } });
    return body.data[0].platformUrl;
  };
  const facebook = await queued('Link');
  assert.equal(await linkOf(facebook), null);
  await run(facebook);
  assert.equal(await linkOf(facebook), `https://www.facebook.com/${meta.facebookPosts[0].id}`);

  const instagram = await queued('Link', 'instagram');
  await run(instagram);
  assert.equal(await linkOf(instagram), 'https://www.instagram.com/p/AbC123/');

  for (const permalink of [undefined, 'javascript:alert(1)']) {
    meta.permalink = permalink;
    const unknown = await queued('No link', 'instagram');
    assert.equal(await run(unknown), 'published');
    assert.equal(await linkOf(unknown), null);
  }
});

test('a failure of follow-up work leaves a successful post successful', async () => {
  const queue = initCommentSyncQueue();
  const realAdd = queue.add;
  queue.add = (async () => { throw new Error('Redis is down'); }) as typeof queue.add;
  try {
    const publication = await queued('Follow-ups fail');
    assert.equal(await run(publication), 'published');
    assert.equal(await contentStatus(publication), 'published');
  } finally {
    queue.add = realAdd;
  }
});

// --- Duplicates -------------------------------------------------------------

test('ten workers with the same job send one post', async () => {
  const publication = await queued('Race');
  const results = await Promise.all(Array.from({ length: 10 }, () => run(publication)));
  assert.equal(results.filter((result) => result === 'published').length, 1);
  assert.equal(results.filter((result) => result === 'skipped').length, 9);
  assert.equal(meta.submissions, 1);
});

test('running a finished job again sends nothing', async () => {
  const publication = await queued('Again');
  await run(publication);
  assert.equal(await run(publication), 'skipped');
  assert.equal(meta.submissions, 1);
});

test('an unclear answer is not repeated; the post is found on the Page instead', async () => {
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: true }];
  const publication = await queued('Really  went out');
  assert.equal(await run(publication), 'checking');
  assert.equal(await run(publication), 'skipped', 'the duplicate found in the live test');
  assert.equal(await contentStatus(publication), 'publishing');

  assert.equal(await checkNow(publication), 'published');
  assert.equal((await reload(publication)).platformPostId, meta.facebookPosts[0].id);
  assert.equal(await contentStatus(publication), 'published');
  assert.equal(meta.submissions, 1);
});

test('a dropped connection and a timeout after sending are treated as unclear', async () => {
  for (const reply of [FakePublishing.networkError('ECONNRESET'), new DOMException('late', 'TimeoutError') as unknown as Error]) {
    meta.submitReplies = [{ reply, takesEffect: true }];
    const publication = await queued(`Dropped ${reply.name}`);
    assert.equal(await run(publication), 'checking');
    assert.equal(await checkNow(publication), 'published');
  }
  assert.equal(meta.submissions, 2);
});

test('an outcome that cannot be confirmed goes to review and is never sent again', async () => {
  meta.submitReplies = [{ reply: FakePublishing.error(500, 1), takesEffect: false }];
  const publication = await queued('Unknown');
  const contentId = publication.content.toString();
  assert.equal(await run(publication), 'checking');
  assert.equal(await checkNow(publication), 'checking');
  meta.feedUnavailable = true;
  assert.equal(await checkNow(publication), 'checking');
  assert.equal(await checkNow(publication), 'needs_review');
  assert.equal(await contentStatus(publication), 'needs_review');

  await recoverPublications();
  assert.equal(await run(publication), 'skipped');
  const retry = await schedule(contentId);
  assert.equal(retry.status, 409);
  assert.match(retry.body.error.message, /First confirm/);
  assert.equal((await call('deleteContent', { token: owner.token, params: { id: contentId } })).status, 409);
  assert.equal((await call('updateContent', { token: owner.token, params: { id: contentId }, body: { caption: 'x' } })).status, 409);
  assert.equal(meta.submissions, 1);

  // Only the owner of the workspace can answer, and only once
  const params = { id: publication._id.toString() };
  assert.equal((await call('resolvePublication', { token: stranger.token, params, body: { outcome: 'published' } })).status, 404);
  const answer = await call('resolvePublication', { token: owner.token, params, body: { outcome: 'not_published' } });
  assert.equal(answer.body.data.status, 'failed');
  assert.equal((await call('resolvePublication', { token: owner.token, params, body: { outcome: 'published' } })).status, 409);

  assert.equal((await schedule(contentId)).status, 200);
  assert.equal(await run(await reload(publication)), 'published');
  assert.equal(meta.facebookPosts.length, 1);
});

test('the user can confirm that a post was published', async () => {
  meta.submitReplies = [{ reply: FakePublishing.error(500, 1), takesEffect: false }];
  const publication = await queued('Confirmed by hand');
  await run(publication);
  for (let check = 0; check < 3; check += 1) await checkNow(publication);
  const answer = await call('resolvePublication', { token: owner.token, params: { id: publication._id.toString() }, body: { outcome: 'published' } });
  assert.equal(answer.body.data.status, 'published');
  assert.equal(await contentStatus(publication), 'published');
});

test('a similar post on the Page is not taken as proof', async () => {
  const text = 'Good morning';
  meta.facebookPosts = [{ id: 'yesterday', text, createdAt: new Date(Date.now() - 24 * HOUR) }];
  meta.submitReplies = [{ reply: FakePublishing.error(500, 1), takesEffect: false }];
  const publication = await queued(text);
  await run(publication);
  assert.equal(await checkNow(publication), 'checking', 'an old post with the same text');

  meta.facebookPosts.push({ id: 'one', text, createdAt: new Date() }, { id: 'two', text, createdAt: new Date() });
  assert.equal(await checkNow(publication), 'checking', 'two candidates');

  // One of them belongs to another publication, which leaves exactly one
  await Publication.create({
    workspace: stranger.workspaceId, content: new Types.ObjectId(), socialAccount: stranger.accounts.facebook,
    platform: 'facebook', status: 'published', platformPostId: 'one',
  });
  assert.equal(await checkNow(publication), 'published');
  assert.equal((await reload(publication)).platformPostId, 'two');
});

test('Instagram settles an unclear answer from the container', async () => {
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: true }];
  const sent = await queued('Went out', 'instagram');
  assert.equal(await run(sent), 'checking');
  assert.equal(await checkNow(sent), 'published');
  assert.equal((await reload(sent)).platformPostId, meta.instagramPosts[0].id);

  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: false }];
  const lost = await queued('Did not go out', 'instagram');
  assert.equal(await run(lost), 'checking');
  assert.equal(await checkNow(lost), 'checking', 'one early answer is not proof');
  assert.equal(await checkNow(lost), 'checking');
  assert.equal(await checkNow(lost), 'retry', 'still unpublished at the last check, so sending is safe');
  await makeDue(lost);
  assert.equal(await run(await reload(lost)), 'published');
  assert.equal(meta.instagramPosts.length, 2);
  assert.equal(meta.containers.size, 2, 'the retry used the same container');
});

test('an Instagram post that appears late is not sent again', async () => {
  meta.submitReplies = [{ reply: FakePublishing.networkError('UND_ERR_SOCKET'), takesEffect: false }];
  const slow = await queued('Slow', 'instagram');
  assert.equal(await run(slow), 'checking');
  assert.equal(await checkNow(slow), 'checking');

  // It is public, although the container still says FINISHED
  meta.instagramPosts.push({ id: 'late_post', text: 'Slow', createdAt: new Date() });
  assert.equal(await checkNow(slow), 'published');
  assert.equal((await reload(slow)).platformPostId, 'late_post');
  assert.equal(meta.submissions, 1);
});

// --- Crashes and leases -----------------------------------------------------

async function crash(publication: StoredPublication, stage: 'before' | 'after'): Promise<void> {
  const child = fork(path.join(__dirname, 'support', 'crashing-worker.js'),
    [publication._id.toString(), publication.workspace.toString(), publication.operationId!, stage, DATABASE],
    { silent: true });
  await new Promise<void>((resolve, reject) => {
    child.once('message', () => resolve());
    child.once('exit', (code) => reject(new Error(`The worker ended early (${code})`)));
  });
  child.removeAllListeners('exit');
  const ended = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGKILL');
  await ended;
}

test('a worker killed before sending: the post is sent once, later', async () => {
  const publication = await queued('Killed before');
  await crash(publication, 'before');
  assert.equal((await reload(publication)).status, 'publishing');
  assert.equal(await reconcilePublication(publication._id), 'skipped', 'the lease still protects it');

  await until(async () => (await reconcilePublication(publication._id)) === 'retry', 'the lease to run out');
  const waiting = await reload(publication);
  assert.equal(waiting.status, 'queued');
  assert.equal(waiting.error?.code, 'WORKER_STOPPED');
  await makeDue(publication);
  assert.equal(await run(waiting), 'published');
  assert.equal(meta.submissions, 1);
  const attempts = await PublicationAttempt.find({ operationId: publication.operationId }).sort({ number: 1 }).lean();
  assert.deepEqual(attempts.map(({ outcome }) => outcome), ['abandoned', 'published']);
});

test('a worker killed after sending: the post is checked, not sent again', async () => {
  const publication = await queued('Killed after');
  await crash(publication, 'after');
  assert.ok((await reload(publication)).submittedAt);
  await until(async () => (await reconcilePublication(publication._id)) === 'checking', 'the lease to run out');
  assert.equal(await checkNow(publication), 'checking');
  assert.equal(await checkNow(publication), 'needs_review');
  assert.equal(meta.submissions, 0, 'this process never sent it');
});

test('a slow worker that lost its lease cannot send', async () => {
  const publication = await queued('Slow worker');
  const slow = await PublicationService.claim(publication._id, publication.workspace, publication.operationId!);
  assert.ok(slow);
  assert.equal(await checkNow(publication), 'retry');
  assert.equal(await PublicationService.markSubmitting(slow, 'Slow worker'), false);
  assert.equal(await PublicationService.markFailed(slow, { code: 'X', message: 'late' }), false);

  await makeDue(publication);
  const again = await PublicationService.claim(publication._id, publication.workspace, publication.operationId!);
  assert.ok(again);
  assert.equal(await PublicationService.markSubmitting(slow, 'Slow worker'), false, 'nor while another worker owns it');
});

test('a lease that ran out stops the owner, even if nobody took over yet', async () => {
  const publication = await queued('Expired');
  const claim = await PublicationService.claim(publication._id, publication.workspace, publication.operationId!);
  await expireLease(publication);
  assert.equal(await PublicationService.markSubmitting(claim!, 'Expired'), false);
});

test('a heartbeat keeps a long publication owned', async () => {
  const realFetch = global.fetch;
  global.fetch = (async (...args: Parameters<typeof fetch>) => {
    if (String(args[0]).includes('graph.facebook.com')) await pause(2_500);
    return realFetch(...args);
  }) as typeof fetch;
  try {
    const publication = await queued('Slow Meta');
    const running = run(publication);
    await pause(2_000);
    assert.equal(await reconcilePublication(publication._id), 'skipped');
    assert.equal(await running, 'published');
  } finally {
    global.fetch = realFetch;
  }
});

test('a late confirmation from Meta wins over review', async () => {
  const publication = await queued('Late');
  const claim = await PublicationService.claim(publication._id, publication.workspace, publication.operationId!);
  await PublicationService.markSubmitting(claim!, 'Late');
  for (let check = 0; check < 4; check += 1) await checkNow(publication);
  assert.equal((await reload(publication)).status, 'needs_review');
  assert.equal(await PublicationService.markPublished(claim!, 'late-id'), true);
  assert.equal((await reload(publication)).platformPostId, 'late-id');
});

// --- Errors and retries -----------------------------------------------------

test('a rate limit waits, then publishes once', async () => {
  meta.submitReplies = [
    { reply: FakePublishing.error(429, 4, undefined, { 'Retry-After': '600' }), takesEffect: false },
    { reply: FakePublishing.error(400, 32), takesEffect: false },
  ];
  const publication = await queued('Limited');
  assert.equal(await run(publication), 'retry');
  const waiting = await reload(publication);
  assert.equal(waiting.status, 'queued');
  assert.equal(await contentStatus(publication), 'queued');
  assert.ok(waiting.nextAttemptAt!.getTime() >= Date.now() + 590_000, 'waits as long as Meta asked');
  assert.equal(await run(waiting), 'skipped', 'not before its time');

  await makeDue(publication);
  assert.equal(await run(waiting), 'retry');
  await makeDue(publication);
  assert.equal(await run(waiting), 'published');
  assert.equal(meta.facebookPosts.length, 1);
  assert.equal((await reload(publication)).operationId, publication.operationId);
});

test('retries end after the last attempt', async () => {
  meta.submitReplies = Array.from({ length: 9 }, () => ({ reply: FakePublishing.error(429, 4), takesEffect: false }));
  const publication = await queued('Always limited');
  const results: string[] = [];
  for (let attempt = 0; attempt < publishingConfig.maxAttempts + 1; attempt += 1) {
    results.push(await run(publication));
    await makeDue(publication);
  }
  assert.deepEqual(results, ['retry', 'retry', 'retry', 'retry', 'failed', 'skipped']);
  assert.equal(meta.submissions, publishingConfig.maxAttempts);
  assert.match((await reload(publication)).error!.message!, /You can reschedule it/);
});

test('permanent errors fail at once with a reason, and show when to reconnect', async () => {
  const cases: Array<[Response, string]> = [
    [FakePublishing.error(400, 100), 'REJECTED_BY_META'],
    [FakePublishing.error(403, 200), 'PERMISSION_DENIED'],
    [FakePublishing.error(400, 190), 'RECONNECT_REQUIRED'],
  ];
  for (const [reply, code] of cases) {
    meta.submitReplies = [{ reply, takesEffect: false }];
    const publication = await queued(`Permanent ${code}`);
    assert.equal(await run(publication), 'failed');
    const saved = await reload(publication);
    assert.equal(saved.error?.code, code);
    assert.ok(saved.error!.message && !saved.error!.message.includes('provider-detail'));
    assert.equal(saved.nextAttemptAt, undefined);
    assert.equal(await contentStatus(publication), 'failed');
    await recoverPublications();
    assert.equal(await run(publication), 'skipped');
  }
  assert.equal(meta.submissions, cases.length);
  assert.equal((await SocialAccount.findById(owner.accounts.facebook).lean())?.status, 'expired');
});

test('an Instagram image that is still processing is tried again with the same container', async () => {
  meta.newContainerStatus = 'IN_PROGRESS';
  const publication = await queued('Processing', 'instagram');
  assert.equal(await run(publication), 'retry');
  assert.equal(meta.submissions, 0);
  for (const container of meta.containers.values()) container.status = 'FINISHED';
  await makeDue(publication);
  assert.equal(await run(publication), 'published');
  assert.equal(meta.containers.size, 1);
});

// --- Rescheduling and deleting ----------------------------------------------

test('only the platform that failed is sent again', async () => {
  const id = await draft('Both', false);
  await schedule(id, ['facebook', 'instagram']);
  assert.equal(await run(await publicationOf(id, 'facebook')), 'published');
  assert.equal(await run(await publicationOf(id, 'instagram')), 'failed');
  assert.equal((await Content.findById(id).lean())?.status, 'failed');

  const both = await schedule(id, ['facebook', 'instagram']);
  assert.equal(both.status, 409);
  assert.match(both.body.error.message, /already published to Facebook/);
  assert.equal((await publicationOf(id, 'instagram')).status, 'failed', 'a refused request changes nothing');

  await Media.create({
    workspace: owner.workspaceId, content: id, uploadedBy: owner.userId, type: 'image', url: 'https://cdn.example/b.jpg',
    publicId: 'b', fileName: 'b.jpg', mimeType: 'image/jpeg', size: 1,
  });
  const before = await publicationOf(id, 'instagram');
  assert.equal((await schedule(id, ['instagram'])).status, 200);
  const next = await publicationOf(id, 'instagram');
  assert.notEqual(next.operationId, before.operationId);
  assert.equal(next.attempts, 0);
  assert.equal(await run(before), 'skipped', 'a job of the old operation does nothing');
  assert.equal(await run(next), 'published');
  assert.equal((await Content.findById(id).lean())?.status, 'published');
  assert.deepEqual([meta.facebookPosts.length, meta.instagramPosts.length], [1, 1]);
});

test('a scheduled post can move to another time', async () => {
  const id = await draft('Moved');
  await schedule(id, ['facebook'], new Date(Date.now() + HOUR).toISOString());
  const first = await publicationOf(id);
  const later = new Date(Date.now() + 2 * HOUR);
  const moved = await schedule(id, ['facebook'], later.toISOString());
  assert.equal(moved.body.data.status, 'scheduled');
  const second = await publicationOf(id);
  assert.equal(second.dueAt?.getTime(), later.getTime());
  const jobs = await initScheduledPublishingQueue().getDelayed();
  const mine = jobs.filter((job) => job.data.contentId === id).map((job) => job.data.operationId);
  assert.deepEqual(mine, [second.operationId], 'only the new job is left');
  assert.equal(await run(first), 'skipped');
});

const unschedule = (id: string, token = owner.token) => call('unscheduleContent', { token, params: { id } });

test('a scheduled post can return to draft, and then nothing is sent', async () => {
  const id = await draft('Not yet');
  assert.equal((await unschedule(id)).status, 409, 'a draft has nothing to cancel');
  await schedule(id, ['facebook'], new Date(Date.now() + HOUR).toISOString());
  const publication = await publicationOf(id);
  assert.equal((await unschedule(id, stranger.token)).status, 404);

  const cancelled = await unschedule(id);
  assert.equal(cancelled.status, 200);
  assert.deepEqual([cancelled.body.data.status, cancelled.body.data.scheduledAt], ['draft', null]);
  assert.equal(await run(publication), 'skipped');
  const jobs = await initScheduledPublishingQueue().getDelayed();
  assert.ok(!jobs.some((job) => job.data.contentId === id));
  await recoverPublications();
  assert.equal(meta.submissions, 0);
  assert.equal((await schedule(id)).status, 200, 'it can be scheduled again');
});

test('cancelling stops only what was not sent', async () => {
  const id = await draft('Half out', true);
  await schedule(id, ['facebook', 'instagram']);
  await run(await publicationOf(id));
  const cancelled = await unschedule(id);
  assert.equal(cancelled.body.data.status, 'published');
  assert.equal(await Publication.countDocuments({ content: id }), 1);

  const unclear = await queued('Unclear');
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: true }];
  await run(unclear);
  assert.equal((await unschedule(unclear.content.toString())).status, 409);

  const both = await draft('One is on its way', true);
  await schedule(both, ['facebook', 'instagram']);
  meta.submitReplies = [{ reply: FakePublishing.error(500, 2), takesEffect: true }];
  assert.equal(await run(await publicationOf(both)), 'checking');
  assert.equal((await unschedule(both)).body.data.status, 'publishing');
  assert.equal(await checkNow(await publicationOf(both)), 'published');
  assert.equal(await Publication.countDocuments({ content: both }), 1);
  assert.equal(meta.instagramPosts.length, 0);
});

test('cancelling and publishing at the same moment never does both', async () => {
  for (let round = 0; round < 8; round += 1) {
    const publication = await queued(`Race ${round}`);
    const sentBefore = meta.facebookPosts.length;
    const [result, cancelled] = await Promise.all([run(publication), unschedule(publication.content.toString())]);
    const sent = meta.facebookPosts.length - sentBefore;
    if (cancelled.status === 200) assert.deepEqual([result, sent], ['skipped', 0]);
    else assert.deepEqual([cancelled.status, result, sent], [409, 'published', 1]);
  }
});

test('simultaneous publish requests start one operation', async () => {
  const id = await draft('Double click');
  const answers = await Promise.all(Array.from({ length: 5 }, () => schedule(id)));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409, 409, 409]);
  assert.equal(await Publication.countDocuments({ content: id }), 1);
});

test('deleting removes the post, its media, records and job', async () => {
  const id = await draft('Delete me', true);
  await schedule(id, ['facebook'], new Date(Date.now() + HOUR).toISOString());
  assert.equal((await call('deleteContent', { token: stranger.token, params: { id } })).status, 404);
  assert.equal(await Content.countDocuments({ _id: id }), 1);

  assert.equal((await call('deleteContent', { token: owner.token, params: { id } })).status, 200);
  assert.deepEqual(
    await Promise.all([Content.countDocuments({ _id: id }), Publication.countDocuments({ content: id }), Media.countDocuments({ content: id })]),
    [0, 0, 0]
  );
  const jobs = await initScheduledPublishingQueue().getDelayed();
  assert.ok(!jobs.some((job) => job.data.contentId === id));
  assert.equal((await call('deleteContent', { token: owner.token, params: { id } })).status, 404);
});

test('a post that is or may be public cannot be deleted', async () => {
  const publication = await queued('Public');
  const params = { id: publication.content.toString() };
  const claim = await PublicationService.claim(publication._id, publication.workspace, publication.operationId!);
  assert.equal((await call('deleteContent', { token: owner.token, params })).status, 409);
  await PublicationService.markPublished(claim!, 'x');
  assert.equal((await call('deleteContent', { token: owner.token, params })).status, 409);
});

test('deleting and publishing at the same moment never does both', async () => {
  for (let round = 0; round < 8; round += 1) {
    meta.reset();
    const publication = await queued(`Tie ${round}`);
    const [result, deletion] = await Promise.all([
      run(publication),
      call('deleteContent', { token: owner.token, params: { id: publication.content.toString() } }),
    ]);
    assert.equal(meta.submissions, deletion.status === 200 ? 0 : 1, `${result} / ${deletion.status}`);
  }
});

test('another workspace cannot schedule or see a post', async () => {
  const id = await draft('Private');
  assert.equal((await schedule(id, ['facebook'], 'now', stranger.token)).status, 400, 'the account is not theirs');
  const theirs = await call('scheduleContent', { token: stranger.token, params: { id }, body: { scheduledAt: 'now', targets: [target('facebook', stranger)] } });
  assert.equal(theirs.status, 404);
  assert.equal(await Publication.countDocuments({ content: id }), 0);
  const publication = await queued('Wrong workspace');
  assert.equal(await runPublication({ publicationId: publication._id, workspaceId: new Types.ObjectId(stranger.workspaceId), operationId: publication.operationId! }), 'skipped');
});

// --- Recovery ---------------------------------------------------------------

test('a post is accepted while the queue is unavailable and gets its job later', async () => {
  const queue = initScheduledPublishingQueue();
  const realAdd = queue.add;
  queue.add = (async () => { throw new Error('Redis is down'); }) as typeof queue.add;
  const id = await draft('Queue down');
  try {
    assert.equal((await schedule(id)).status, 200);
    assert.equal((await recoverPublications())?.jobsCreated, 0);
  } finally {
    queue.add = realAdd;
  }
  assert.equal((await recoverPublications())?.jobsCreated, 1);
  assert.equal((await recoverPublications())?.jobsCreated, 0, 'no second job for the same attempt');
});

test('scheduling and recovery do not hang while Redis does not answer', async () => {
  const queue = initScheduledPublishingQueue();
  const { add, getJob } = queue;
  queue.add = queue.getJob = (() => new Promise(() => undefined)) as never;
  publishingConfig.queueTimeoutMs = 200;
  const id = await draft('Redis is silent');
  try {
    const startedAt = Date.now();
    assert.equal((await schedule(id)).status, 200);
    await recoverPublications();
    assert.ok(Date.now() - startedAt < 2_000);
  } finally {
    Object.assign(queue, { add, getJob });
    publishingConfig.queueTimeoutMs = 2_000;
  }
  assert.equal((await recoverPublications())?.jobsCreated, 1);
});

test('posts far past their time fail instead of going out, and others still go', async () => {
  const late = await queued('Much too late');
  const recent = await queued('A little late');
  await Publication.updateOne({ _id: late._id }, { $set: { dueAt: new Date(Date.now() - 2 * HOUR) } });
  await Publication.updateOne({ _id: recent._id }, { $set: { dueAt: new Date(Date.now() - 10 * 60_000) } });
  assert.equal(await run(late), 'skipped');
  assert.equal((await recoverPublications())?.missed, 1);
  assert.equal((await reload(late)).error?.code, 'SCHEDULE_MISSED');
  assert.equal(await contentStatus(late), 'failed');
  assert.equal(await run(recent), 'published');
});

test('records from before R2.2 are adopted without sending anything twice', async () => {
  const base = { workspace: owner.workspaceId, socialAccount: owner.accounts.facebook, platform: 'facebook' as const };
  const post = (caption: string, scheduledAt: Date) =>
    Content.create({ workspace: owner.workspaceId, createdBy: owner.userId, caption, status: 'scheduled', scheduledAt });
  const waiting = await post('Old waiting', new Date(Date.now() + 5 * 60_000));
  const stale = await post('Old overdue', new Date(Date.now() - 48 * HOUR));
  const stuck = await post('Old stuck', new Date(Date.now() - HOUR));
  const failed = await post('Old failed', new Date(Date.now() - HOUR));
  const published = await post('Old published', new Date(Date.now() - HOUR));
  await Publication.create([
    { ...base, content: failed._id, status: 'failed', attempts: 1 },
    { ...base, content: published._id, status: 'published', platformPostId: 'old' },
    { ...base, content: waiting._id, status: 'pending' },
    { ...base, content: stale._id, status: 'pending' },
    { ...base, content: stuck._id, status: 'publishing', attempts: 1, lastAttemptAt: new Date(Date.now() - HOUR) },
  ]);
  const summary = await recoverPublications();
  assert.equal(summary?.adopted, 5);
  assert.equal((await Content.findById(failed._id).lean())?.status, 'failed');
  assert.equal((await Content.findById(published._id).lean())?.status, 'published');
  assert.equal(summary?.missed, 1);
  assert.equal(summary?.jobsCreated, 1);
  const stuckNow = await publicationOf(stuck._id.toString());
  assert.equal(stuckNow.status, 'publishing');
  assert.equal(stuckNow.error?.code, 'OUTCOME_UNKNOWN');
  assert.equal(meta.submissions, 0);
});

test('after Redis loses everything, posts are published from MongoDB, once', async () => {
  const id = await draft('Survives Redis');
  await schedule(id, ['facebook'], new Date(Date.now() + 1_500).toISOString());
  await (await getRedisClient()).flushdb();
  assert.equal(await initScheduledPublishingQueue().getJobCountByTypes('delayed', 'waiting'), 0);

  initScheduledPublishingWorker();
  const [first, second] = [await recoverPublications(), await recoverPublications()];
  assert.deepEqual([first?.jobsCreated, second?.jobsCreated], [1, 0]);
  await until(async () => (await publicationOf(id)).status === 'published', 'the worker to publish');
  await until(async () => (await Content.findById(id).lean())?.status === 'published', 'the post status');
  assert.equal(meta.submissions, 1);
});

test('the health check reports what it depends on', async () => {
  const response = await fetch(baseUrl.replace('/api/v1', '/health'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', mongodb: 'up', redis: 'up' });
});
