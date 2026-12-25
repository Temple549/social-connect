/**
 * The home page, read from real posts, comments and numbers in MongoDB. Comments and answers come
 * in through the real code; only Meta is replaced.
 */
process.env.REDIS_DB = '8'; // This suite empties Redis; the others must not notice
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import { CALENDAR_CAPTION_LENGTH, type Dashboard, type Platform, type PublicationStatus } from '../contracts';
import { Comment } from '../models/Comment';
import { Content } from '../models/Content';
import { Metric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { closeAllQueues } from '../queues/queue-factory';
import { syncComments } from '../services/comment.service';
import { createSocialAccount } from '../services/meta.service';
import { createContractClient } from './support/contract-client';
import { FakeEngagement, type FakeComment } from './support/fake-engagement';
import { connectTestDatabase } from './support/test-environment';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const meta = new FakeEngagement();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

interface Person { token: string; userId: string; workspaceId: string }
let owner: Person;
let stranger: Person;
let accounts: Record<Platform, string>;

/** As at Meta: on Facebook the author of a comment has the ID of the Page, on Instagram another ID than the account. */
const ACCOUNTS = {
  facebook: { platformAccountId: 'u-Mama Bakes', accountName: 'Mama Bakes' },
  instagram: { platformAccountId: 'instagram-account', accountName: 'mama.bakes' },
};
const connect = async (person: Person, platform: Platform) =>
  (await createSocialAccount(person.workspaceId, {
    platform, ...ACCOUNTS[platform], pageId: 'page', pageAccessToken: 'secret-token', instagramAccount: null,
  } as Parameters<typeof createSocialAccount>[1])).id;

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'H', lastName: 'P', workspaceName: label },
  });
  return { token: body.data.accessToken, userId: body.data.user.id, workspaceId: body.data.workspace.id };
}

type Part = { platform?: Platform; status?: PublicationStatus; at?: number; extra?: object };
/** A post with one publication per part; `at` is in milliseconds from now. */
async function post(caption: string | undefined, parts: Part[], person = owner): Promise<string> {
  const content = await Content.create({ workspace: person.workspaceId, createdBy: person.userId, caption, status: parts.length ? 'scheduled' : 'draft' });
  for (const { platform = 'facebook', status = 'pending', at = HOUR, extra } of parts) {
    const when = new Date(Date.now() + at);
    await Publication.create({
      workspace: person.workspaceId, content: content._id, platform, status, dueAt: when,
      socialAccount: person === owner ? accounts[platform] : new Types.ObjectId(), platformAccountId: ACCOUNTS[platform].platformAccountId,
      ...(status === 'published' ? { publishedAt: when, platformPostId: `${platform === 'instagram' ? 'ig' : 'fb'}-${content._id}` } : {}), ...extra,
    });
  }
  return content._id.toString();
}
const published = (caption: string, platform: Platform = 'facebook', at = -HOUR) => post(caption, [{ platform, status: 'published', at }]);

/** Comments arrive as they do in the app: read from Meta and stored. */
async function receive(contentId: string, comments: FakeComment[], platform: Platform = 'facebook'): Promise<void> {
  meta.comments = comments;
  await syncComments(new Types.ObjectId(contentId), new Types.ObjectId(owner.workspaceId), platform);
}
let minutes = 0;
const comment = (text: string, author?: string, extra: Partial<FakeComment> = {}): FakeComment =>
  ({ id: `c-${text}`, text, author, at: new Date(Date.now() - (minutes += 1) * MINUTE).toISOString(), ...extra });
const answerBy = (author: string): Partial<FakeComment> => ({ replies: [comment(`reply ${minutes}`, author)] });

async function home(person = owner): Promise<Dashboard> {
  const answer = await call('getDashboard', { token: person.token });
  assert.equal(answer.status, 200, answer.text);
  return answer.body.data;
}
const open = async () => (await home()).comments.map(({ message }) => message);
const reading = (contentId: string, publication: Types.ObjectId, name: string, value: number, hoursAgo: number, platform: Platform = 'facebook') => ({
  workspace: new Types.ObjectId(owner.workspaceId), content: new Types.ObjectId(contentId), publication, socialAccount: new Types.ObjectId(accounts[platform]),
  platform, name, value, period: 'lifetime', measuredAt: new Date(Date.now() - hoursAgo * HOUR), sourceMetric: name,
});

before(async () => {
  await connectTestDatabase('socialconnect_dashboard_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Comment.init(), Metric.init(), Publication.init(), SocialAccount.init(), Content.init()]);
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
  minutes = 0;
  await Promise.all([Comment, Metric, Publication, SocialAccount, Content].map((model) => (model as typeof Comment).deleteMany({})));
  accounts = { facebook: await connect(owner, 'facebook'), instagram: await connect(owner, 'instagram') };
});

after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('a new workspace has nothing, and says so', async () => {
  const nothing = { comingUp: [], latestPosts: [], comments: [], moreComments: false, drafts: [], hasPosts: false };
  assert.deepEqual(await home(), nothing);
  assert.equal((await call('getDashboard')).status, 401);
});

test('what comes up is what still waits, the earliest first, one line per post', async () => {
  await post('Both', [{ at: 2 * HOUR }, { platform: 'instagram', at: 2 * HOUR }]);
  await post('First', [{ at: HOUR }]);
  await post('Half out', [{ status: 'published', at: -HOUR }, { platform: 'instagram', at: 3 * HOUR }]);
  // Late, being sent, waiting for a retry, failed or unclear is not "coming up"
  await post('Late', [{ at: -MINUTE }]);
  for (const status of ['queued', 'publishing', 'failed', 'needs_review'] as const) await post(status, [{ status, at: HOUR }]);
  const { comingUp } = await home();
  assert.deepEqual(comingUp.map(({ caption, platforms }) => [caption, platforms.join('+')]), [
    ['First', 'facebook'], ['Both', 'facebook+instagram'], ['Half out', 'instagram'],
  ]);
});

test('five posts come up, also when all are on both platforms at the same moment', async () => {
  const at = HOUR;
  for (let n = 0; n < 7; n += 1) await post(`Post ${n}`, [{ at }, { platform: 'instagram', at }]);
  // The same moment to the millisecond, so only the post keeps the two platforms together
  await Publication.updateMany({}, { $set: { dueAt: new Date(Date.now() + HOUR) } });
  const { comingUp } = await home();
  assert.equal(comingUp.length, 5);
  assert.ok(comingUp.every(({ platforms }) => platforms.length === 2));
});

test('the latest posts carry the newest number of each platform, and a missing one is not zero', async () => {
  const both = await post('Both', [{ status: 'published', at: -30 * HOUR }, { platform: 'instagram', status: 'published', at: -HOUR }]);
  const plain = await published('No numbers', 'facebook', -2 * HOUR);
  const idOf = async (platform: Platform) => (await Publication.findOne({ content: both, platform }))!._id as Types.ObjectId;
  const [facebook, instagram] = [await idOf('facebook'), await idOf('instagram')];
  await Metric.insertMany([
    reading(both, facebook, 'post_media_view', 128, 1), reading(both, facebook, 'post_media_view', 90, 9),
    reading(both, facebook, 'post_reactions_by_type_total', 0, 1), reading(both, facebook, 'post_clicks', 7, 1),
    reading(both, instagram, 'views', 84, 2, 'instagram'),
  ]);
  const { latestPosts, hasPosts } = await home();
  assert.equal(hasPosts, true);
  assert.deepEqual(latestPosts.map(({ id }) => id), [both, plain]);
  assert.deepEqual(latestPosts.map(({ publications }) => publications.map(({ platform, readings }) => [platform, readings])), [
    [
      ['facebook', [{ name: 'post_media_view', value: 128 }, { name: 'post_reactions_by_type_total', value: 0 }]],
      ['instagram', [{ name: 'views', value: 84 }]],
    ],
    [['facebook', []]],
  ]);
});

test('five latest posts, each with both platforms although one was published much later', async () => {
  for (let n = 1; n <= 7; n += 1) {
    await post(`Post ${n}`, [{ status: 'published', at: -n * HOUR }, { platform: 'instagram', status: 'published', at: -n * HOUR - 9 * DAY }]);
  }
  await post('Failed', [{ status: 'failed', at: -MINUTE }]);
  const { latestPosts } = await home();
  assert.deepEqual(latestPosts.map(({ caption }) => caption), ['Post 1', 'Post 2', 'Post 3', 'Post 4', 'Post 5']);
  assert.ok(latestPosts.every(({ publications }) => publications.length === 2));
});

test('on Facebook a comment is open until the Page answers it, here or there', async () => {
  const id = await published('Post');
  await receive(id, [
    comment('nobody answered', 'Ada'),
    comment('another visitor answered', 'Ada', answerBy('Ben')),
    comment('answered on Facebook', 'Ada', answerBy('Mama Bakes')),
    comment('our own', 'Mama Bakes'),
    comment('author not shared'),
    comment('cannot be answered', 'Ada', { canComment: false }),
  ]);
  assert.deepEqual(await open(), ['nobody answered', 'another visitor answered', 'author not shared']);
});

test('on Instagram our own words are recognised by the username', async () => {
  const id = await published('Post', 'instagram');
  await receive(id, [
    comment('nobody answered', 'ada'),
    comment('answered on Instagram', 'ada', answerBy('mama.bakes')),
    comment('our own', 'mama.bakes'),
    comment('hidden', 'ada', { hidden: true }),
  ], 'instagram');
  assert.deepEqual(await open(), ['nobody answered']);
});

test('an answer sent with the app counts at once, and no longer when it is deleted', async () => {
  const id = await published('Post');
  const question = comment('How much?', 'Ada');
  await receive(id, [question]);
  const [{ id: commentId }] = (await home()).comments;
  const sent = await call('replyToComment', { token: owner.token, params: { id, commentId }, body: { message: 'Five' } });
  assert.equal(sent.status, 201, sent.text);
  assert.deepEqual(await open(), []);

  // A fresh answer is given some minutes to appear at Meta
  await Comment.collection.updateMany({ repliedAt: { $exists: true } }, { $set: { createdAt: new Date(Date.now() - HOUR) } });
  await receive(id, [question]);
  assert.deepEqual(await open(), ['How much?'], 'the answer was removed on Facebook');
});

test('the newest four comments are shown, and that there are more', async () => {
  const id = await published(`🎂${'x'.repeat(300)}`);
  await receive(id, ['1', '2', '3', '4'].map((text) => comment(text, 'Ada')));
  assert.equal((await home()).moreComments, false);
  minutes = 0;
  await receive(id, [comment('😀'.repeat(200), 'Ada'), ...['1', '2', '3', '4'].map((text) => comment(text, 'Ada'))]);
  const { comments, moreComments } = await home();
  assert.deepEqual([comments.length, moreComments], [4, true]);
  assert.equal(comments[0].message, '😀'.repeat(CALENDAR_CAPTION_LENGTH), 'cut between characters');
  assert.equal([...comments[0].caption!].length, CALENDAR_CAPTION_LENGTH);
  assert.deepEqual([comments[0].contentId, comments[0].authorName, comments[0].platform], [id, 'Ada', 'facebook']);
  assert.doesNotMatch(JSON.stringify(comments), /u-Ada/, 'IDs of authors stay here');
});

test('comments count only where the user can answer and the app still looks', async () => {
  const recent = await published('Recent', 'facebook', -29 * DAY);
  const old = await published('Old', 'facebook', -31 * DAY);
  await receive(recent, [comment('recent', 'Ada')]);
  await receive(old, [comment('old', 'Ada')]);
  assert.deepEqual(await open(), ['recent']);

  await SocialAccount.updateOne({ _id: accounts.facebook }, { $set: { status: 'expired' } });
  assert.deepEqual(await open(), [], 'without access nobody can answer');
  // Connected again: a new record for the same Page
  await SocialAccount.deleteOne({ _id: accounts.facebook });
  accounts.facebook = await connect(owner, 'facebook');
  assert.deepEqual(await open(), ['recent']);
});

test('the three drafts changed last, with or without text', async () => {
  for (const caption of ['A', 'B', undefined, 'D']) await post(caption, []);
  await Content.updateOne({ caption: 'A' }, { $set: { caption: 'A, changed' } });
  assert.deepEqual((await home()).drafts.map(({ caption }) => caption), ['A, changed', 'D', null]);
});

test('nothing of another workspace is ever shown', async () => {
  await post('Draft', []);
  await post('Coming', [{}]);
  await receive(await published('Out'), [comment('Hello', 'Ada')]);
  assert.ok((await home()).comments.length === 1);
  // Even with the same Page connected there
  await connect(stranger, 'facebook');
  assert.deepEqual(await home(stranger), { comingUp: [], latestPosts: [], comments: [], moreComments: false, drafts: [], hasPosts: false });

  // A reply stored in another workspace answers nothing here
  const asked = (await Comment.findOne({ message: 'Hello' }))!;
  await Comment.create({
    workspace: stranger.workspaceId, content: asked.content, publication: asked.publication, socialAccount: asked.socialAccount,
    platform: 'facebook', platformCommentId: 'theirs', parentComment: asked._id, message: 'x', status: 'active', repliedAt: new Date(),
  });
  assert.deepEqual(await open(), ['Hello']);
});

test('a post deleted at that moment is left out', async () => {
  const gone = await post('Gone', [{}]);
  await post('Stays', [{ at: 2 * HOUR }]);
  await Content.deleteOne({ _id: gone });
  assert.deepEqual((await home()).comingUp.map(({ caption }) => caption), ['Stays']);
});

test('38,000 comments are not all searched for answers', async () => {
  const workspace = new Types.ObjectId(owner.workspaceId);
  const posts: Array<{ content: Types.ObjectId; publication: Types.ObjectId }> = [];
  for (let n = 0; n < 30; n += 1) {
    const content = new Types.ObjectId(await published(`Post ${n}`, 'facebook', -n * HOUR));
    posts.push({ content, publication: (await Publication.findOne({ content }))!._id as Types.ObjectId });
  }
  const stored = (n: number, extra: object) => ({
    workspace, ...posts[n % 30], socialAccount: new Types.ObjectId(accounts.facebook), platform: 'facebook', platformCommentId: `${n}`, message: `m${n}`,
    status: 'active', canReply: true, authorPlatformId: `v${n}`, postedAt: new Date(Date.now() - n * MINUTE), createdAt: new Date(), updatedAt: new Date(), ...extra,
  });
  // Every tenth one is open
  const comments = Array.from({ length: 20_000 }, (_, n) => {
    const _id = new Types.ObjectId();
    const reply = stored(n, { platformCommentId: `r${n}`, parentComment: _id, canReply: false, authorPlatformId: ACCOUNTS.facebook.platformAccountId });
    return [stored(n, { _id }), ...(n % 10 === 9 ? [] : [reply])];
  }).flat();
  await Comment.collection.insertMany(comments);
  assert.deepEqual(await open(), ['m9', 'm19', 'm29', 'm39']);

  // Not measured in seconds, which depend on the computer: the database reads each comment once,
  // and looks for answers only until there are enough open ones
  const database = mongoose.connection.db!;
  await database.command({ profile: 2 });
  await home();
  await database.command({ profile: 0 });
  const reads = await database.collection('system.profile').find({ ns: `${database.databaseName}.comments`, op: 'command' }).toArray();
  assert.equal(reads.length, 1);
  assert.ok(reads[0].docsExamined < comments.length + 100, `read ${reads[0].docsExamined}`);
});
