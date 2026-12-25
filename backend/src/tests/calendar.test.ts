/**
 * The calendar and moving posts, against the real API, MongoDB, Redis and publishing code.
 * Only Meta is replaced.
 */
import './support/own-redis-db-calendar';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { publishingConfig } from '../config/publishing';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import { MAX_CALENDAR_POSTS, type Calendar, type Platform } from '../contracts';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { PublicationAttempt } from '../models/PublicationAttempt';
import { SocialAccount } from '../models/SocialAccount';
import { Workspace } from '../models/Workspace';
import { closeAllQueues } from '../queues/queue-factory';
import { initScheduledPublishingQueue } from '../queues/scheduled-publishing.queue';
import { createSocialAccount } from '../services/meta.service';
import { runPublication } from '../services/publication-orchestrator.service';
import { recoverPublications } from '../services/publication-recovery.service';
import type { StoredPublication } from '../services/PublicationService';
import { createContractClient } from './support/contract-client';
import { FakePublishing } from './support/fake-publishing';
import { connectTestDatabase } from './support/test-environment';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const meta = new FakePublishing();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Person { token: string; userId: string; workspaceId: string; accounts: Record<Platform, string> }
let owner: Person;
let stranger: Person;

const registration = (label: string, extra: object = {}) => ({
  email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'C', lastName: 'T', workspaceName: label, ...extra,
});

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', { body: registration(label) });
  const workspaceId = body.data.workspace.id;
  const accounts = {} as Record<Platform, string>;
  for (const platform of ['facebook', 'instagram'] as const) {
    accounts[platform] = (await createSocialAccount(workspaceId, {
      platform, platformAccountId: `${platform}-${label}`, accountName: `${label} on ${platform}`, pageId: `page-${label}`,
      pageAccessToken: 'secret-token', instagramAccount: null,
    } as Parameters<typeof createSocialAccount>[1])).id;
  }
  return { token: body.data.accessToken, userId: body.data.user.id, workspaceId, accounts };
}

const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const waiting = async (id: string) => (await initScheduledPublishingQueue().getDelayed()).filter((job) => job.data.contentId === id);

async function scheduled(caption: string, at: string, platforms: Platform[] = ['facebook'], person = owner): Promise<string> {
  const { body } = await call('createContent', { token: person.token, body: { caption } });
  const id: string = body.data.id;
  if (platforms.includes('instagram')) {
    await Media.create({
      workspace: person.workspaceId, content: id, uploadedBy: person.userId, type: 'image',
      url: 'https://cdn.example/a.jpg', publicId: `asset-${id}`, fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1,
    });
  }
  const answer = await call('scheduleContent', {
    token: person.token, params: { id },
    body: { scheduledAt: at, targets: platforms.map((platform) => ({ platform, socialAccountId: person.accounts[platform] })) },
  });
  assert.equal(answer.status, 200, answer.text);
  return id;
}

const move = (id: string, expectedAt: string, scheduledAt: string, token = owner.token) =>
  call('moveContent', { token, params: { id }, body: { expectedAt, scheduledAt } });
const publicationOf = async (id: string, platform: Platform = 'facebook') =>
  (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
const run = (publication: StoredPublication) =>
  runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
const makeDue = (id: string, at = new Date()) => Publication.updateMany({ content: id }, { $set: { dueAt: at } });

async function calendar(from: string, to: string, token = owner.token): Promise<Calendar> {
  const answer = await call('getCalendar', { token, query: { from, to } });
  assert.equal(answer.status, 200, answer.text);
  return answer.body.data;
}

before(async () => {
  await connectTestDatabase('socialconnect_calendar_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Content, SocialAccount, PublicationAttempt, Workspace].map((model) => (model as typeof Content).createCollection()));
  await Publication.createIndexes();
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
  await Promise.all([Publication.deleteMany({}), PublicationAttempt.deleteMany({}), Content.deleteMany({}), Media.deleteMany({})]);
  await SocialAccount.updateMany({}, { $set: { status: 'connected' } });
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

// --- Time zone of the workspace ----------------------------------------------

test('a workspace takes its zone from registration, or has none', async () => {
  const known = await call('register', { body: registration('zoned', { timeZone: 'Africa/Lagos' }) });
  assert.equal(known.body.data.workspace.timeZone, 'Africa/Lagos');
  for (const timeZone of ['Mars/Base', '+01:00', undefined]) {
    const answer = await call('register', { body: registration('unzoned', { timeZone }) });
    assert.equal(answer.status, 201, 'an unknown zone never blocks signing up');
    assert.equal(answer.body.data.workspace.timeZone, null);
  }
});

test('the zone can be changed, only for the own workspace, and moves no post', async () => {
  const at = inHours(30);
  const id = await scheduled('Stays', at);
  const changed = await call('updateWorkspace', { token: owner.token, body: { timeZone: 'America/New_York' } });
  assert.equal(changed.body.data.timeZone, 'America/New_York');
  assert.equal((await call('getWorkspace', { token: owner.token })).body.data.timeZone, 'America/New_York');
  assert.equal((await call('getWorkspace', { token: stranger.token })).body.data.timeZone, null);
  assert.equal((await publicationOf(id)).dueAt?.toISOString(), at);
  for (const timeZone of ['Mars/Base', '+01:00', '', undefined]) {
    assert.equal((await call('updateWorkspace', { token: owner.token, body: { timeZone } })).status, 400, String(timeZone));
  }
  assert.equal((await call('getWorkspace', { token: owner.token })).body.data.timeZone, 'America/New_York');
});

// --- The calendar ------------------------------------------------------------

test('the calendar lists what is due in the range, in order, and nothing else', async () => {
  const [first, second, third] = [inHours(10), inHours(20), inHours(30)];
  const late = await scheduled('Second', second);
  const early = await scheduled('First', first, ['facebook', 'instagram']);
  await scheduled('Third', third);
  await call('createContent', { token: owner.token, body: { caption: 'A draft' } });
  await scheduled('Not yours', first, ['facebook'], stranger);

  const { posts, complete } = await calendar(first, third);
  assert.deepEqual(posts.map(({ caption }) => caption), ['First', 'Second'], 'the end of the range is not included');
  assert.equal(complete, true);
  assert.deepEqual([posts[0].id, posts[1].id], [early, late]);
  assert.deepEqual(
    posts[0].publications.map(({ platform, status, dueAt, accountName }) => ({ platform, status, dueAt, accountName })).sort((a, b) => a.platform.localeCompare(b.platform)),
    (['facebook', 'instagram'] as const).map((platform) => ({ platform, status: 'pending', dueAt: first, accountName: `owner on ${platform}` }))
  );
  assert.deepEqual((await calendar(first, third, stranger.token)).posts.map(({ caption }) => caption), ['Not yours']);
});

test('platforms due on different days appear on their own days', async () => {
  const id = await scheduled('Two days', inHours(10), ['facebook', 'instagram']);
  await Publication.updateOne({ content: id, platform: 'facebook' }, { $set: { status: 'published', dueAt: new Date(Date.now() - DAY) } });
  const past = await calendar(inHours(-48), inHours(0));
  assert.deepEqual(past.posts[0].publications.map(({ platform, status }) => [platform, status]), [['facebook', 'published']]);
  const coming = await calendar(inHours(0), inHours(48));
  assert.deepEqual(coming.posts[0].publications.map(({ platform, status }) => [platform, status]), [['instagram', 'pending']]);
});

test('a long caption is cut between characters, and a removed account has no name', async () => {
  const id = await scheduled('🎉'.repeat(200), inHours(5));
  await SocialAccount.updateOne({ _id: owner.accounts.facebook }, { $set: { workspace: new Types.ObjectId() } });
  try {
    const [post] = (await calendar(inHours(0), inHours(10))).posts;
    assert.equal(post.id, id);
    assert.equal(post.caption, '🎉'.repeat(140));
    assert.equal(post.publications[0].accountName, null);
  } finally {
    await SocialAccount.updateOne({ _id: owner.accounts.facebook }, { $set: { workspace: owner.workspaceId } });
  }
});

test('the range is checked, and leaving posts out is admitted', async () => {
  const day = (days: number) => new Date(Date.now() + days * DAY).toISOString();
  for (const [from, to] of [[day(2), day(1)], [day(1), day(1)], [day(0), day(46)], ['2027-01-01', '2027-01-31'], ['x', 'y']]) {
    assert.equal((await call('getCalendar', { token: owner.token, query: { from, to } })).status, 400, `${from} ${to}`);
  }
  const contents = Array.from({ length: MAX_CALENDAR_POSTS + 1 }, (_, number) => ({
    _id: new Types.ObjectId(), workspace: owner.workspaceId, createdBy: owner.userId, caption: `Post ${number}`, status: 'scheduled',
  }));
  await Content.insertMany(contents);
  await Publication.insertMany(contents.map(({ _id }, number) => ({
    workspace: owner.workspaceId, content: _id, socialAccount: owner.accounts.facebook, platform: 'facebook', status: 'pending',
    operationId: `op-${number}`, dueAt: new Date(Date.now() + HOUR + number * 1000),
  })));
  const full = await calendar(inHours(0), inHours(24));
  assert.deepEqual([full.posts.length, full.complete], [MAX_CALENDAR_POSTS, false]);
  await Content.deleteOne({ _id: contents[0]._id });
  await Publication.deleteOne({ content: contents[0]._id });
  const fits = await calendar(inHours(0), inHours(24));
  assert.deepEqual([fits.posts.length, fits.complete], [MAX_CALENDAR_POSTS, true]);
});

test('reading a month uses the index, not every publication', async () => {
  await scheduled('Indexed', inHours(5));
  const plan = await Publication.find({ workspace: new Types.ObjectId(owner.workspaceId), dueAt: { $gte: new Date(), $lt: new Date(Date.now() + DAY) } })
    .sort({ dueAt: 1, _id: 1 }).explain('queryPlanner');
  assert.match(JSON.stringify(plan), /workspace_1_dueAt_1/);
});

// --- Moving ------------------------------------------------------------------

test('a moved post keeps its accounts and is sent once, at the new time only', async () => {
  const from = inHours(1);
  const id = await scheduled('Moved', from, ['facebook', 'instagram']);
  const old = await publicationOf(id);
  const to = inHours(50);
  const moved = await move(id, from, to);
  assert.equal(moved.status, 200, moved.text);
  assert.deepEqual([moved.body.data.status, moved.body.data.scheduledAt], ['scheduled', to]);
  for (const platform of ['facebook', 'instagram'] as const) {
    const publication = await publicationOf(id, platform);
    assert.equal(publication.dueAt?.toISOString(), to);
    assert.equal(publication.socialAccount.toString(), owner.accounts[platform]);
    assert.equal(publication.platformAccountId, `${platform}-owner`);
  }
  assert.equal((await waiting(id)).length, 2, 'the old jobs are gone');
  assert.equal(await run(old), 'skipped', 'a leftover job of the old time does nothing');
  await makeDue(id);
  assert.equal(await run(await publicationOf(id)), 'published');
  assert.equal(await run(await publicationOf(id, 'instagram')), 'published');
  assert.deepEqual([meta.facebookPosts.length, meta.instagramPosts.length], [1, 1]);
});

test('an old page cannot revive a cancelled post or undo another move', async () => {
  const from = inHours(1);
  const id = await scheduled('Cancelled elsewhere', from);
  const other = inHours(3);
  assert.equal((await move(id, from, other)).status, 200);
  assert.equal((await move(id, from, inHours(5))).status, 409, 'it was looking at the first time');
  assert.equal((await publicationOf(id)).dueAt?.toISOString(), other);

  assert.equal((await call('unscheduleContent', { token: owner.token, params: { id } })).status, 200);
  assert.equal((await move(id, other, inHours(5))).status, 409);
  assert.equal(await Publication.countDocuments({ content: id }), 0);
  assert.equal((await Content.findById(id).lean())?.status, 'draft');
  await recoverPublications();
  assert.equal(meta.submissions, 0);
});

test('only a waiting post moves', async () => {
  const from = inHours(1);
  const id = await scheduled('State by state', from);
  for (const status of ['queued', 'publishing', 'needs_review', 'failed', 'published'] as const) {
    await Publication.updateOne({ content: id }, { $set: { status } });
    assert.equal((await move(id, from, inHours(2))).status, 409, status);
    assert.equal((await publicationOf(id)).status, status, 'and it is left as it was');
  }
});

test('if one platform is out, only the waiting one moves; one that waits for a retry is not dropped', async () => {
  const from = inHours(1);
  const id = await scheduled('Half out', from, ['facebook', 'instagram']);
  await Publication.updateOne({ content: id, platform: 'facebook' }, { $set: { status: 'published', platformPostId: 'p-1' } });
  const before = await publicationOf(id);
  const to = inHours(9);
  assert.equal((await move(id, from, to)).status, 200);
  assert.deepEqual(await publicationOf(id), before, 'the published one is untouched');
  assert.equal((await publicationOf(id, 'instagram')).dueAt?.toISOString(), to);

  await Publication.updateOne({ content: id, platform: 'facebook' }, { $set: { status: 'queued', attempts: 1 } });
  assert.equal((await move(id, to, inHours(10))).status, 409);
  assert.equal(await Publication.countDocuments({ content: id }), 2);
});

test('a move is refused for a past time, a missing account, another workspace or an unknown post', async () => {
  const from = inHours(1);
  const id = await scheduled('Refusals', from);
  assert.equal((await move(id, from, inHours(-1))).status, 400);
  assert.equal((await move(id, from, 'now')).status, 400, 'moving never means publishing now');
  assert.equal((await call('moveContent', { token: owner.token, params: { id }, body: { scheduledAt: inHours(2) } })).status, 400);
  assert.equal((await move(id, from, inHours(2), stranger.token)).status, 404);
  assert.equal((await move(new Types.ObjectId().toString(), from, inHours(2))).status, 404);
  await SocialAccount.updateOne({ _id: owner.accounts.facebook }, { $set: { status: 'expired' } });
  const refused = await move(id, from, inHours(2));
  assert.equal(refused.status, 409);
  assert.match(refused.body.error.message, /no longer connected/);
  assert.equal((await publicationOf(id)).dueAt?.toISOString(), from, 'nothing changed');
});

test('two moves at the same moment: one wins', async () => {
  for (let round = 0; round < 6; round += 1) {
    const from = inHours(1);
    const id = await scheduled(`Two tabs ${round}`, from, ['facebook', 'instagram']);
    const times = [inHours(5), inHours(6), inHours(7)];
    const answers = await Promise.all(times.map((time) => move(id, from, time)));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409]);
    const won = times[answers.findIndex(({ status }) => status === 200)];
    assert.deepEqual((await Publication.find({ content: id }).lean()).map(({ dueAt }) => dueAt?.toISOString()), [won, won]);
    assert.equal((await waiting(id)).length, 2);
  }
});

test('moving while a worker starts: it is sent or moved, never both', async () => {
  let sentRounds = 0;
  for (let round = 0; round < 12; round += 1) {
    const id = await scheduled(`Race ${round}`, inHours(1));
    const now = new Date();
    await makeDue(id, now);
    const publication = await publicationOf(id);
    const sentBefore = meta.facebookPosts.length;
    const [result, moved] = await Promise.all([run(publication), move(id, now.toISOString(), inHours(4))]);
    const sent = meta.facebookPosts.length - sentBefore;
    sentRounds += sent;
    if (moved.status === 200) {
      assert.deepEqual([result, sent, (await publicationOf(id)).status], ['skipped', 0, 'pending']);
    } else {
      assert.deepEqual([moved.status, result, sent], [409, 'published', 1]);
    }
  }
  assert.ok(sentRounds <= 12);
});

test('moving and cancelling at the same moment leaves one clear result', async () => {
  for (let round = 0; round < 8; round += 1) {
    const from = inHours(1);
    const id = await scheduled(`Cancel race ${round}`, from);
    const [moved, cancelled] = await Promise.all([
      move(id, from, inHours(4)),
      call('unscheduleContent', { token: owner.token, params: { id } }),
    ]);
    assert.equal(cancelled.status, 200, 'cancelling always works on a waiting post');
    assert.ok([200, 409].includes(moved.status), moved.text);
    assert.equal(await Publication.countDocuments({ content: id }), 0, 'a cancelled post stays cancelled');
    assert.equal((await Content.findById(id).lean())?.status, 'draft');
  }
});

test('a post can be moved while the queue does not answer, and gets its job later', async () => {
  const from = inHours(1);
  const id = await scheduled('No queue', from);
  const queue = initScheduledPublishingQueue();
  const realAdd = queue.add.bind(queue);
  queue.add = (() => Promise.reject(new Error('Redis is down'))) as typeof queue.add;
  const soon = new Date(Date.now() + publishingConfig.recoveryHorizonMs / 2).toISOString();
  try {
    assert.equal((await move(id, from, soon)).status, 200);
  } finally {
    queue.add = realAdd;
  }
  await recoverPublications();
  const { operationId } = await publicationOf(id);
  assert.ok((await waiting(id)).some((job) => job.data.operationId === operationId));
});
