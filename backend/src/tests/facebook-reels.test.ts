/**
 * Reels on Facebook, with the real API, MongoDB and Redis. Only Meta is replaced. A Reel takes three
 * calls, so the question is asked for each: what if it fails, is lost, or the worker stops there?
 */
process.env.REDIS_DB = '6'; // This suite empties Redis; the others must not notice
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import { publishingConfig } from '../config/publishing';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import { checkPost, type Platform, type VideoFacts } from '../contracts';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { PublicationAttempt } from '../models/PublicationAttempt';
import { SocialAccount } from '../models/SocialAccount';
import { closeAllQueues } from '../queues/queue-factory';
import { createSocialAccount } from '../services/meta.service';
import { reconcilePublication, runPublication } from '../services/publication-orchestrator.service';
import type { StoredPublication } from '../services/PublicationService';
import { createContractClient } from './support/contract-client';
import { FakePublishing, PUBLIC_REEL } from './support/fake-publishing';
import { connectTestDatabase } from './support/test-environment';

const meta = new FakePublishing();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);
let owner: { token: string; userId: string; workspaceId: string; accounts: Record<Platform, string> };

const FILE = 'https://res.cloudinary.com/test-cloud/video/upload/v1/party.mp4';
const facts: VideoFacts = { duration: 12, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30 };
type File = { width?: number; height?: number; video?: Partial<VideoFacts> };

async function videoPost(caption?: string, { width = 1080, height = 1920, video }: File = {}): Promise<string> {
  const { body } = await call('createContent', { token: owner.token, body: { caption } });
  await Media.create({
    workspace: owner.workspaceId, content: body.data.id, uploadedBy: owner.userId, type: 'video', url: FILE,
    publicId: `social-connect/media/${new Types.ObjectId()}`, fileName: 'party.mp4', mimeType: 'video/mp4', size: 2_000_000, width, height,
    video: { ...facts, ...video },
  });
  return body.data.id;
}
interface Target { platform?: Platform; asReel?: boolean }
const schedule = (id: string, targets: Target[] = [{ asReel: true }], scheduledAt = 'now') =>
  call('scheduleContent', {
    token: owner.token, params: { id },
    body: { scheduledAt, targets: targets.map(({ platform = 'facebook', ...rest }) => ({ platform, socialAccountId: owner.accounts[platform], ...rest })) },
  });
const publicationOf = async (id: string, platform: Platform = 'facebook') =>
  (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
async function queued(caption?: string): Promise<string> {
  const id = await videoPost(caption);
  const answer = await schedule(id);
  assert.equal(answer.status, 200, answer.text);
  return id;
}
async function run(id: string, platform: Platform = 'facebook') {
  await Publication.updateMany({ content: id, status: 'queued' }, { $set: { dueAt: new Date() } });
  const publication = await publicationOf(id, platform);
  return runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
}
async function check(id: string) {
  const { _id } = await publicationOf(id);
  await Publication.updateOne({ _id }, { $set: { leaseExpiresAt: new Date(0) } });
  return reconcilePublication(_id);
}
const setReel = (change: object) => meta.reels.forEach((reel) => Object.assign(reel, change));
/** What was sent to Facebook, without the questions. */
const steps = () => meta.calls.filter((line) => /^(POST|LOAD)/.test(line)).map((line) => line.replace(/^POST \S+ /, '').replace(/^LOAD.*/, 'load'));
const publicReels = () => [...meta.reels.values()].filter(({ post }) => post).length;
/** Stop the worker at the moment it makes this call. Nothing after it runs, as in a crash. */
async function crashAt(id: string, isCall: (url: string, init?: RequestInit) => boolean, isAnswered: boolean) {
  const faked = global.fetch;
  const { _id } = await publicationOf(id);
  let crashed = false;
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (!isCall(String(input), init)) return faked(input, init);
    if (isAnswered) await faked(input, init);
    crashed = true;
    // From here on every write of this worker is refused, as if it were gone
    await Publication.updateOne({ _id }, { $set: { leaseOwner: 'gone' } });
    throw FakePublishing.networkError('ECONNRESET');
  }) as typeof fetch;
  try {
    await run(id);
  } finally {
    global.fetch = faked;
  }
  assert.ok(crashed);
}

before(async () => {
  Object.assign(publishingConfig, { containerPollMs: 2 });
  await connectTestDatabase('socialconnect_reels_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Publication, PublicationAttempt, Content, SocialAccount, Media].map((model) => (model as typeof Content).init()));
  await (await getRedisClient()).flushdb();
  meta.install();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  const { body } = await call('register', {
    body: { email: `reels-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'R', lastName: 'T', workspaceName: 'Reels' },
  });
  const workspaceId = body.data.workspace.id;
  const accounts = {} as Record<Platform, string>;
  for (const platform of ['facebook', 'instagram'] as const) {
    accounts[platform] = (await createSocialAccount(workspaceId, {
      platform, platformAccountId: `${platform}-1`, accountName: 'Reels', pageId: 'page-1', pageAccessToken: 'secret-token', instagramAccount: null,
    } as Parameters<typeof createSocialAccount>[1])).id;
  }
  owner = { token: body.data.accessToken, userId: body.data.user.id, workspaceId, accounts };
});
beforeEach(async () => {
  meta.reset();
  await (await getRedisClient()).flushdb();
});
after(async () => {
  meta.uninstall();
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.disconnect();
});

test('three steps, one Reel, and "published" only when it is public', async () => {
  const id = await queued('Party');
  assert.equal(await run(id), 'checking');
  assert.deepEqual(steps(), ['start', 'load', 'finish']);
  const [[reelId, reel]] = [...meta.reels];
  assert.deepEqual([reel.fileUrl, reel.post?.text], [FILE, 'Party']);
  let publication = await publicationOf(id);
  assert.deepEqual([publication.status, publication.providerContainerId, publication.error?.code], ['publishing', reelId, 'VIDEO_PROCESSING']);

  // Ready to be watched is not yet public
  for (const state of [{ state: 'processing' }, { publishing: 'in_progress' }, { state: 'ready', processing: 'complete', publishing: 'not_started' }]) {
    setReel(state);
    assert.equal(await check(id), 'checking', JSON.stringify(state));
  }
  setReel(PUBLIC_REEL);
  assert.equal(await check(id), 'published');
  publication = await publicationOf(id);
  // The post in the feed, where comments and numbers are
  assert.deepEqual([publication.status, publication.platformPostId, publication.error], ['published', reel.post!.id, undefined]);
  assert.equal(meta.submissions, 1);
  const shown = (await call('listPublications', { token: owner.token, params: { contentId: id } })).body.data;
  assert.deepEqual(shown.map(({ asReel, status }: { asReel: boolean; status: string }) => [asReel, status]), [[true, 'published']]);
});

test('both spellings in the guide of Meta mean "done"; a draft or a planned Reel is not public', async () => {
  const id = await queued(undefined);
  await run(id);
  for (const publishStatus of ['draft', 'scheduled']) {
    setReel({ ...PUBLIC_REEL, publishStatus });
    assert.equal(await check(id), 'checking', publishStatus);
  }
  setReel({ ...PUBLIC_REEL, publishing: 'completed', publishStatus: undefined });
  assert.equal(await check(id), 'published');
  // Without a text the post cannot be found, but the Reel itself is known
  assert.equal((await publicationOf(id)).platformPostId, [...meta.reels.keys()][0]);
});

test('a lost answer to the last step is settled by asking about exactly that Reel, also without a text', async () => {
  for (const takesEffect of [true, false]) {
    const id = await queued(undefined);
    meta.submitReplies.push({ reply: FakePublishing.networkError('ECONNRESET'), takesEffect });
    assert.equal(await run(id), 'checking');
    if (takesEffect) {
      setReel(PUBLIC_REEL);
      assert.equal(await check(id), 'published');
    } else {
      // Not a sign of it, but no proof either. It is not sent again; the user decides
      let result = 'checking';
      for (let n = 0; n < 20 && result === 'checking'; n += 1) result = await check(id);
      assert.equal(result, 'needs_review');
    }
    assert.equal(meta.submissions, 1);
    meta.reset();
  }
});

test('a passing refusal of the last step is repeated with the same Reel', async () => {
  const id = await queued('Party');
  meta.submitReplies.push({ reply: FakePublishing.error(400, 32), takesEffect: false });
  assert.equal(await run(id), 'retry');
  assert.equal(await run(id), 'checking');
  assert.deepEqual(steps(), ['start', 'load', 'finish', 'finish']);
  assert.deepEqual([meta.reels.size, publicReels()], [1, 1]);
});

test('a lasting refusal is explained, and trying again starts a new Reel', async () => {
  for (const [code, words] of [[1363128, /length of this video/], [1363127, /too few pixels/], [1363129, /pictures per second/]] as const) {
    const id = await queued('Party');
    meta.submitReplies.push({ reply: FakePublishing.error(400, 100, code), takesEffect: false });
    assert.equal(await run(id), 'failed');
    assert.match((await publicationOf(id)).error!.message!, words);
    assert.equal((await schedule(id)).status, 200);
    assert.equal((await publicationOf(id)).providerContainerId, undefined);
    assert.equal(await run(id), 'checking');
    assert.deepEqual([meta.reels.size, publicReels()], [2, 1]);
    meta.reset();
  }
});

test('while the file does not arrive, nothing is published and a new Reel is tried', async () => {
  const refusal = () => new Response(JSON.stringify({ debug_info: { type: 'ProcessingFailedError', message: 'provider-detail-must-never-leak' } }), { status: 400 });
  for (const reply of [refusal(), new Response('{"success":false}'), new Response('<html>', { status: 502 }), FakePublishing.networkError('ECONNRESET')]) {
    const id = await queued('Party');
    meta.loadReplies.push(reply);
    assert.equal(await run(id), 'retry');
    const publication = await publicationOf(id);
    assert.deepEqual([publication.providerContainerId, publication.submittedAt], [undefined, undefined]);
    assert.doesNotMatch(JSON.stringify(publication), /provider-detail/);
    assert.equal(await run(id), 'checking');
    assert.deepEqual(steps(), ['start', 'load', 'start', 'load', 'finish']);
    assert.equal(publicReels(), 1);
    meta.reset();
  }
  const id = await queued('Party');
  meta.loadReplies = Array.from({ length: 5 }, refusal);
  for (let n = 1; n < publishingConfig.maxAttempts; n += 1) assert.equal(await run(id), 'retry');
  assert.equal(await run(id), 'failed');
  assert.equal((await publicationOf(id)).error?.message, 'Facebook could not load the video. It was not published. You can reschedule it.');
  assert.equal(meta.submissions, 0);
});

test('a slow file is waited for; one that never arrives is loaded anew', async () => {
  const id = await queued('Party');
  meta.newReel.afterLoading = { state: 'processing', uploading: 'in_progress' };
  assert.equal(await run(id), 'retry');
  assert.equal((await publicationOf(id)).error?.message, 'Facebook is still loading the video. Trying again automatically.');
  setReel({ state: 'upload_complete', uploading: 'complete' });
  assert.equal(await run(id), 'checking');
  assert.deepEqual(steps(), ['start', 'load', 'finish'], 'the same Reel');

  meta.reset();
  const other = await queued('Party');
  meta.newReel.afterLoading = { state: 'uploading', uploading: 'in_progress' };
  assert.equal(await run(other), 'retry');
  assert.equal(await run(other), 'retry');
  meta.newReel.afterLoading = { state: 'upload_complete', uploading: 'completed' };
  assert.equal(await run(other), 'checking');
  assert.deepEqual(steps(), ['start', 'load', 'start', 'load', 'finish']);
  assert.equal(publicReels(), 1);
});

test('a file that Facebook cannot use is refused with a reason, before and after publishing', async () => {
  const problems = [
    // As in Meta's own example
    { state: 'processing', processing: 'not_started', processingError: 'provider-detail-must-never-leak' },
    { state: 'error' },
    { state: 'processing', processing: 'error' },
  ];
  for (const problem of problems) {
    const id = await queued('Party');
    meta.newReel.afterLoading = { uploading: 'complete', ...problem };
    assert.equal(await run(id), 'failed', JSON.stringify(problem));
    assert.equal(meta.submissions, 0);
    meta.reset();

    const later = await queued('Party');
    assert.equal(await run(later), 'checking');
    setReel(problem);
    assert.equal(await check(later), 'failed', JSON.stringify(problem));
    const publication = await publicationOf(later);
    assert.equal(publication.error?.code, 'MEDIA_REJECTED');
    assert.doesNotMatch(JSON.stringify(publication), /provider-detail/);
    meta.reset();
  }
  // It did not arrive after all: an expired Reel is replaced
  const id = await queued('Party');
  meta.newReel.afterLoading = { state: 'expired', uploading: 'error' };
  assert.equal(await run(id), 'retry');
  meta.newReel.afterLoading = { state: 'upload_complete', uploading: 'complete' };
  assert.equal(await run(id), 'checking');
  assert.deepEqual([meta.reels.size, publicReels()], [2, 1]);
});

const isStep = (phase: string) => (url: string, init?: RequestInit) => url.includes('/video_reels') && String(init?.body).includes(`upload_phase=${phase}`);
const isLoad = (url: string) => url.includes('rupload.facebook.com');
for (const [name, isCall, isAnswered, reels] of [
  ['start', isStep('start'), true, 2],
  ['loading, before it began', isLoad, false, 2],
  ['loading, after the file arrived', isLoad, true, 1],
] as const) {
  test(`a worker that stops at ${name}: later one Reel is published`, async () => {
    const id = await queued('Party');
    await crashAt(id, isCall, isAnswered);
    assert.equal(publicReels(), 0);
    assert.equal(await check(id), 'retry');
    assert.equal(await run(id), 'checking');
    assert.deepEqual([meta.reels.size, publicReels(), meta.submissions], [reels, 1, 1]);
  });
}

test('a worker that stops at the last step: the Reel is asked about, not sent again', async () => {
  const id = await queued(undefined);
  await crashAt(id, isStep('finish'), true);
  assert.equal(await check(id), 'checking');
  setReel(PUBLIC_REEL);
  assert.equal(await check(id), 'published');
  assert.deepEqual([meta.reels.size, meta.submissions], [1, 1]);
});

test('a Reel that is already public is never told to go public again', async () => {
  for (const state of [PUBLIC_REEL, { state: 'processing', publishing: 'in_progress' }]) {
    const id = await queued('Party');
    meta.submitReplies.push({ reply: FakePublishing.error(400, 32), takesEffect: true });
    assert.equal(await run(id), 'retry');
    setReel(state);
    assert.equal(await run(id), 'checking');
    setReel(PUBLIC_REEL);
    assert.equal(await check(id), 'published');
    assert.equal(meta.submissions, 1);
    meta.reset();
  }
});

test('two workers at the same moment send one Reel', async () => {
  const id = await queued('Party');
  const results = await Promise.all([run(id), run(id), run(id)]);
  assert.deepEqual(results.sort(), ['checking', 'skipped', 'skipped']);
  assert.deepEqual(steps(), ['start', 'load', 'finish']);
});

test('the choice stays when a post is moved, and is made anew when it is scheduled again', async () => {
  const id = await videoPost('Party');
  const [at, later] = [1, 2].map((days) => new Date(Date.now() + days * 86_400_000).toISOString());
  assert.equal((await schedule(id, [{ asReel: true }, { platform: 'instagram' }], at)).status, 200);
  const moved = await call('moveContent', { token: owner.token, params: { id }, body: { scheduledAt: later, expectedAt: at } });
  assert.equal(moved.status, 200, moved.text);
  assert.deepEqual([(await publicationOf(id)).asReel, (await publicationOf(id, 'instagram')).asReel], [true, false]);

  assert.equal((await schedule(id, [{}])).status, 200);
  assert.equal((await publicationOf(id)).asReel, false);
  await run(id);
  assert.deepEqual([meta.videos.size, meta.reels.size], [1, 0]);
});

test('what does not fit is refused before anything is scheduled', async () => {
  const id = await videoPost('Long', { video: { duration: 95 } });
  const refused = await schedule(id);
  assert.equal(refused.status, 400);
  assert.deepEqual(refused.body.error.data.issues.map(({ code }: { code: string }) => code), ['VIDEO_TOO_LONG']);
  assert.equal(await Publication.countDocuments({ content: id }), 0);
  assert.equal((await schedule(id, [{}])).status, 200, 'as a normal video it fits');

  const onInstagram = await schedule(await videoPost('x'), [{ platform: 'instagram', asReel: true }]);
  assert.equal(onInstagram.status, 400);
  const { body } = await call('createContent', { token: owner.token, body: { caption: 'Only text' } });
  assert.deepEqual((await schedule(body.data.id)).body.error.data.issues.map(({ code }: { code: string }) => code), ['REEL_NEEDS_VIDEO']);
});

test('the worker checks once more, with the rules for Reels', async () => {
  const id = await queued('Party');
  await Media.updateOne({ content: id }, { $set: { 'video.duration': 200 } });
  assert.equal(await run(id), 'failed');
  assert.equal((await publicationOf(id)).error?.code, 'VIDEO_TOO_LONG');
  assert.deepEqual(steps(), []);
});

test('the rules for Reels', () => {
  const judge = ({ width = 1080, height = 1920, video }: File, asReel = true) =>
    checkPost('facebook', { caption: null, media: [{ type: 'video', mimeType: 'video/mp4', size: 1, width, height, video: { ...facts, ...video } }] }, asReel)
      .map(({ severity, code }) => `${severity} ${code}`);
  const table: Array<[File, string[]]> = [
    [{}, []],
    [{ video: { duration: 2.9 } }, ['stop VIDEO_TOO_SHORT']],
    [{ video: { duration: 3 } }, []],
    // Sound often runs a moment longer than the picture
    [{ video: { duration: 90.04 } }, []],
    [{ video: { duration: 91 } }, ['stop VIDEO_TOO_LONG']],
    [{ width: 540, height: 960 }, []],
    [{ width: 480, height: 854 }, ['stop VIDEO_TOO_SMALL']],
    [{ width: 720, height: 720 }, ['warning VIDEO_TOO_SMALL']],
    [{ width: 1920, height: 1080 }, ['warning VIDEO_NOT_UPRIGHT']],
    [{ width: 1080, height: 2340 }, ['stop VIDEO_SHAPE_NOT_SUPPORTED']],
    [{ width: 2560, height: 1080 }, ['stop VIDEO_SHAPE_NOT_SUPPORTED']],
    [{ width: 1080, height: 1922 }, []],
    [{ video: { frameRate: 23.98 } }, []],
    [{ video: { frameRate: 12 } }, ['warning VIDEO_MAY_BE_REFUSED']],
    [{ video: { frameRate: 120 } }, ['warning VIDEO_MAY_BE_REFUSED']],
    [{ video: { audioCodec: 'opus' } }, ['warning VIDEO_MAY_BE_REFUSED']],
    [{ video: { audioCodec: null, frameRate: null } }, []],
    [{ video: { videoCodec: 'hevc' } }, []],
    [{ video: { videoCodec: 'mp4v' } }, ['stop VIDEO_FORMAT_NOT_SUPPORTED']],
  ];
  for (const [file, expected] of table) assert.deepEqual(judge(file), expected, JSON.stringify(file));
  // None of this holds for a normal video
  assert.deepEqual(judge({ width: 480, height: 1300, video: { duration: 600, frameRate: 12 } }, false), []);
});
