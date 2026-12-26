/**
 * Videos from the first request to the published post, with the real API, MongoDB and Redis. Only
 * Meta and Cloudinary are replaced. Again the question is: how often was it sent?
 */
process.env.REDIS_DB = '7'; // This suite empties Redis; the others must not notice
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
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
import { VideoUpload } from '../models/VideoUpload';
import { closeAllQueues } from '../queues/queue-factory';
import { createSocialAccount } from '../services/meta.service';
import { reconcilePublication, runPublication } from '../services/publication-orchestrator.service';
import { recoverPublications } from '../services/publication-recovery.service';
import type { StoredPublication } from '../services/PublicationService';
import { removeOldUploads } from '../services/video-upload.service';
import { createContractClient } from './support/contract-client';
import { FakePublishing } from './support/fake-publishing';
import { connectTestDatabase } from './support/test-environment';
import { madeVideo, phoneVideo } from './support/video-files';

const HOUR = 3_600_000;
const meta = new FakePublishing();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);

/** Cloudinary: what was uploaded there, and how it answers. */
const stored = new Map<string, Buffer>();
let removed: string[] = [];
let cloudinaryFails = false;
let bytesServed = 0;
/** Runs while a file is read, to let things happen at that moment. */
let whileReading: () => Promise<unknown> = async () => undefined;
const addressOf = (publicId: string) => `https://res.cloudinary.com/test-cloud/video/upload/v1/${publicId}.mp4`;
const real = { resource: cloudinary.api.resource, destroy: cloudinary.uploader.destroy };

interface Person { token: string; userId: string; workspaceId: string; accounts: Record<Platform, string> }
let owner: Person;
let stranger: Person;

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'V', lastName: 'T', workspaceName: label },
  });
  const workspaceId = body.data.workspace.id;
  const accounts = {} as Record<Platform, string>;
  for (const platform of ['facebook', 'instagram'] as const) {
    accounts[platform] = (await createSocialAccount(workspaceId, {
      platform, platformAccountId: `${platform}-${label}`, accountName: label, pageId: `page-${label}`, pageAccessToken: 'secret-token', instagramAccount: null,
    } as Parameters<typeof createSocialAccount>[1])).id;
  }
  return { token: body.data.accessToken, userId: body.data.user.id, workspaceId, accounts };
}

const draft = async (caption?: string, person = owner): Promise<string> =>
  (await call('createContent', { token: person.token, body: { caption } })).body.data.id;
const start = (id: string, changes: object = {}, person = owner) =>
  call('startVideoUpload', { token: person.token, params: { id }, body: { fileName: 'party.mp4', mimeType: 'video/mp4', size: 2_000_000, ...changes } });
const finish = (id: string, uploadId: string, person = owner) =>
  call('finishVideoUpload', { token: person.token, params: { id, uploadId } });
/** Without the endpoint, which allows 20 uploads in 10 minutes. */
async function sent(id: string, file: Buffer = phoneVideo(), person = owner) {
  const upload = await VideoUpload.create({
    workspace: person.workspaceId, content: id, user: person.userId, publicId: `social-connect/media/${new Types.ObjectId()}`,
    fileName: 'party.mp4', mimeType: 'video/mp4', expiresAt: new Date(Date.now() + HOUR),
  });
  stored.set(upload.publicId, file);
  return { uploadId: upload._id.toString(), publicId: upload.publicId };
}
async function videoPost(caption?: string, file?: Buffer): Promise<string> {
  const id = await draft(caption);
  const answer = await finish(id, (await sent(id, file)).uploadId);
  assert.equal(answer.status, 200, answer.text);
  return id;
}

const schedule = (id: string, platforms: Platform[] = ['facebook'], scheduledAt = 'now') =>
  call('scheduleContent', { token: owner.token, params: { id }, body: { scheduledAt, targets: platforms.map((platform) => ({ platform, socialAccountId: owner.accounts[platform] })) } });
const publicationOf = async (id: string, platform: Platform = 'facebook') =>
  (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
async function queued(caption?: string, platform: Platform = 'facebook'): Promise<string> {
  const id = await videoPost(caption);
  const answer = await schedule(id, [platform]);
  assert.equal(answer.status, 200, answer.text);
  return id;
}
async function run(id: string, platform: Platform = 'facebook') {
  const publication = await publicationOf(id, platform);
  return runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
}
async function check(id: string, platform: Platform = 'facebook') {
  const { _id } = await publicationOf(id, platform);
  await Publication.updateOne({ _id }, { $set: { leaseExpiresAt: new Date(0) } });
  return reconcilePublication(_id);
}
const again = async (id: string) => {
  await Publication.updateMany({ content: id }, { $set: { dueAt: new Date() } });
  return run(id, 'instagram');
};
const contentStatus = async (id: string) => (await Content.findById(id).lean())?.status;
const setState = (state: string) => meta.videos.forEach((video) => { video.state = state; });

before(async () => {
  Object.assign(publishingConfig, { containerPollMs: 5 });
  await connectTestDatabase('socialconnect_videos_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Publication, PublicationAttempt, Content, SocialAccount, Media, VideoUpload].map((model) => (model as typeof Content).init()));
  await (await getRedisClient()).flushdb();
  meta.install();
  const others = global.fetch;
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'res.cloudinary.com') return others(input, init);
    await whileReading();
    const file = [...stored].find(([publicId]) => url.href === addressOf(publicId))?.[1];
    const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init?.headers).get('Range') ?? '') ?? [];
    if (cloudinaryFails || !file || !from) return new Response('no', { status: cloudinaryFails ? 503 : 404 });
    const part = file.subarray(Number(from), Number(to) + 1);
    bytesServed += part.length;
    return new Response(new Uint8Array(part), { status: 206 });
  }) as typeof fetch;
  cloudinary.api.resource = (async (publicId: string, options: { resource_type?: string }) => {
    assert.equal(options.resource_type, 'video');
    if (cloudinaryFails) throw { error: { http_code: 500, message: 'provider-detail-must-never-leak' } };
    const file = stored.get(publicId);
    if (!file) throw { error: { http_code: 404, message: 'Resource not found' } };
    return { public_id: publicId, bytes: file.length, secure_url: addressOf(publicId), format: 'mp4' };
  }) as unknown as typeof cloudinary.api.resource;
  cloudinary.uploader.destroy = (async (publicId: string, options: { resource_type?: string }) => {
    if (cloudinaryFails) throw new Error('Cloudinary is down');
    if (options.resource_type === 'video') removed.push(publicId);
    return { result: stored.delete(publicId) ? 'ok' : 'not found' };
  }) as unknown as typeof cloudinary.uploader.destroy;
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  owner = await signUp('owner');
  stranger = await signUp('stranger');
});

beforeEach(async () => {
  meta.reset();
  stored.clear();
  removed = [];
  cloudinaryFails = false;
  bytesServed = 0;
  whileReading = async () => undefined;
  await Promise.all([Publication, PublicationAttempt, Content, Media, VideoUpload].map((model) => (model as typeof Content).deleteMany({})));
  await SocialAccount.updateMany({}, { $set: { status: 'connected' } });
  await (await getRedisClient()).flushdb();
});

after(async () => {
  meta.uninstall();
  Object.assign(cloudinary.api, { resource: real.resource });
  cloudinary.uploader.destroy = real.destroy;
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

// --- Uploading ----------------------------------------------------------------

test('permission is for one new file only, and the secret stays here', async () => {
  const id = await draft('Party');
  const answer = await start(id);
  assert.equal(answer.status, 201, answer.text);
  const { url, fields, uploadId, expiresAt } = answer.body.data;
  assert.equal(url, 'https://api.cloudinary.com/v1_1/test-cloud/video/upload');
  const { signature, api_key: key, ...signed } = fields;
  // Exactly these values, so the browser can neither choose the name nor replace a file
  assert.deepEqual(Object.keys(signed).sort(), ['allowed_formats', 'overwrite', 'public_id', 'timestamp']);
  assert.deepEqual([signed.overwrite, signed.allowed_formats, key], ['false', 'mp4,mov', 'test-key']);
  const text = Object.entries(signed).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => `${name}=${value}`).join('&');
  assert.equal(signature, createHash('sha1').update(`${text}test-secret`).digest('hex'));
  assert.ok(Math.abs(Number(signed.timestamp) * 1_000 - Date.now()) < 5_000);
  assert.ok(Date.parse(expiresAt) > Date.now() + HOUR, 'longer than Cloudinary accepts the signature');
  assert.ok(!answer.text.includes('test-secret'));
  assert.notEqual((await start(id)).body.data.fields.public_id, signed.public_id);
  assert.equal((await VideoUpload.findById(uploadId))!.publicId, signed.public_id);
});

test('no permission for what could not be used, or for the post of somebody else', async () => {
  const id = await draft('Party');
  for (const changes of [{ size: 100 * 1024 * 1024 + 1 }, { size: 0 }, { mimeType: 'video/webm' }, { mimeType: 'image/jpeg' }, { fileName: ' ' }]) {
    assert.equal((await start(id, changes)).status, 400, JSON.stringify(changes));
  }
  assert.equal((await start(id, {}, stranger)).status, 404);
  assert.equal((await start(new Types.ObjectId().toString())).status, 404);
  await Content.updateOne({ _id: id }, { $set: { status: 'scheduled' } });
  assert.equal((await start(id)).status, 409);
  assert.equal(await VideoUpload.countDocuments(), 0);
});

test('what a post gets is read from the file itself, without loading it', async () => {
  const id = await draft('Party');
  const { uploadId, publicId } = await sent(id);
  const { status, body } = await finish(id, uploadId);
  assert.equal(status, 200);
  const { type, url, width, height, size, video, fileName } = body.data;
  assert.deepEqual([type, url, width, height, size, fileName], ['video', addressOf(publicId), 1080, 1920, phoneVideo().length, 'party.mp4']);
  assert.deepEqual(video, { duration: 6.033, videoCodec: 'h264', audioCodec: 'aac', frameRate: 30.5 });
  assert.ok(bytesServed < 600_000, `${bytesServed} of ${size}`);
  assert.equal((await call('listMedia', { token: owner.token, params: { id } })).body.data.length, 1);
});

test('asking again after a lost answer, also at the same moment, adds the video once', async () => {
  const id = await draft('Party');
  const { uploadId } = await sent(id);
  const answers = await Promise.all([finish(id, uploadId), finish(id, uploadId), finish(id, uploadId)]);
  answers.push(await finish(id, uploadId));
  assert.deepEqual(answers.map(({ status }) => status), [200, 200, 200, 200]);
  assert.equal(new Set(answers.map(({ body }) => body.data.id)).size, 1);
  assert.equal(await Media.countDocuments(), 1);
  assert.deepEqual(removed, []);
});

test('a file that is no video, or too large, is refused with a reason and removed', async () => {
  for (const [file, reason] of [
    [Buffer.from('this is only a text with some words in it'), /could not be read as a video/],
    [phoneVideo().subarray(0, 1_000_000), /could not be read as a video/],
    [Buffer.alloc(100 * 1024 * 1024 + 1), /at most 100 MB/],
  ] as const) {
    const id = await draft('Party');
    const { uploadId, publicId } = await sent(id, file);
    const answer = await finish(id, uploadId);
    assert.equal(answer.status, 400);
    assert.match(answer.body.error.message, reason);
    assert.deepEqual(removed.splice(0), [publicId]);
    assert.equal((await finish(id, uploadId)).status, 404);
  }
  assert.equal(await Media.countDocuments(), 0);
});

test('while Cloudinary does not answer nothing is lost, and asking again succeeds', async () => {
  const id = await draft('Party');
  const { uploadId } = await sent(id);
  cloudinaryFails = true;
  const answer = await finish(id, uploadId);
  assert.equal(answer.status, 502);
  assert.doesNotMatch(answer.text, /provider-detail|Cloudinary/);
  cloudinaryFails = false;
  assert.equal((await finish(id, uploadId)).status, 200);

  const other = await draft('Not sent yet');
  const early = await start(other);
  assert.match((await finish(other, early.body.data.uploadId)).body.error.message, /did not arrive/);
});

test('an upload belongs to one post of one workspace', async () => {
  const [id, other] = [await draft('Mine'), await draft('Also mine')];
  const { uploadId } = await sent(id);
  assert.equal((await finish(id, uploadId, stranger)).status, 404);
  assert.equal((await finish(await draft('Theirs', stranger), uploadId, stranger)).status, 404);
  assert.equal((await finish(other, uploadId)).status, 404);
  assert.equal(await Media.countDocuments(), 0);
  assert.deepEqual(removed, []);
});

test('a post scheduled while its video was checked does not change', async () => {
  const id = await draft('Text only');
  const { uploadId } = await sent(id);
  whileReading = async () => { whileReading = async () => undefined; assert.equal((await schedule(id, ['facebook'], new Date(Date.now() + HOUR).toISOString())).status, 200); };
  assert.equal((await finish(id, uploadId)).status, 409);
  assert.equal(await Media.countDocuments(), 0);
});

test('files that never became part of a post are removed, all others stay', async () => {
  const id = await draft('Party');
  const used = await sent(id);
  await finish(id, used.uploadId);
  // The answer to the database was lost after the video was stored
  await VideoUpload.updateOne({ _id: used.uploadId }, { $unset: { media: 1 } });
  const left = await sent(await draft('Broken off'));
  const fresh = await sent(await draft('On its way'));
  const old = new Date(Date.now() - HOUR);
  await VideoUpload.updateMany({ publicId: { $ne: fresh.publicId } }, { $set: { expiresAt: old } });

  cloudinaryFails = true;
  await removeOldUploads();
  assert.equal(await VideoUpload.countDocuments({ publicId: left.publicId }), 1, 'tried again next time');
  cloudinaryFails = false;
  await removeOldUploads();
  assert.deepEqual(removed, [left.publicId]);
  assert.deepEqual((await VideoUpload.find().lean()).map(({ publicId }) => publicId), [fresh.publicId]);

  await VideoUpload.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal(await removeOldUploads(), 0, 'not at the very moment it ends: somebody may be finishing it');
});

test('removing a video or its post removes the file', async () => {
  for (const remove of [
    async (id: string) => call('deleteMedia', { token: owner.token, params: { contentId: id, mediaId: (await Media.findOne({ content: id }))!.id } }),
    async (id: string) => call('deleteContent', { token: owner.token, params: { id } }),
  ]) {
    const id = await videoPost('Party');
    const { publicId } = (await Media.findOne({ content: id }))!;
    assert.equal((await remove(id)).status, 200);
    assert.deepEqual(removed.splice(0), [publicId]);
  }
});

test('a post that does not fit a platform is not scheduled', async () => {
  const id = await videoPost('Short', madeVideo({ seconds: 2 }));
  const refused = await schedule(id, ['facebook', 'instagram']);
  assert.equal(refused.status, 400);
  assert.deepEqual(refused.body.error.data.issues.map(({ platform, code }: { platform: string; code: string }) => [platform, code]), [['instagram', 'VIDEO_TOO_SHORT']]);
  assert.equal((await schedule(id, ['facebook'])).status, 200);
});

// --- Facebook -----------------------------------------------------------------

test('Facebook: sent once, "publishing" while it is prepared, "published" when it is ready', async () => {
  const id = await queued('Party');
  assert.equal(await run(id), 'checking');
  assert.equal(meta.submissions, 1);
  const [[videoId, video]] = [...meta.videos];
  assert.deepEqual([video.text, video.url], ['Party', (await Media.findOne({ content: id }))!.url]);
  let publication = await publicationOf(id);
  assert.deepEqual([publication.status, publication.providerContainerId, publication.error?.code, publication.settledAt], ['publishing', videoId, 'VIDEO_PROCESSING', undefined]);
  assert.equal(await contentStatus(id), 'publishing');
  assert.equal((await call('getNotifications', { token: owner.token })).body.data.newCount, 0, 'no news yet');

  for (const state of ['uploading', 'upload_complete', 'processing']) {
    setState(state);
    assert.equal(await check(id), 'checking', state);
  }
  setState('ready');
  assert.equal(await check(id), 'published');
  publication = await publicationOf(id);
  // The post in the feed, where comments and numbers are, not the video
  assert.deepEqual([publication.status, publication.platformPostId, publication.error], ['published', video.id, undefined]);
  assert.ok(publication.settledAt);
  assert.equal(await contentStatus(id), 'published');
  assert.equal(meta.submissions, 1);
  const attempts = await PublicationAttempt.find({ publication: publication._id }).lean();
  assert.deepEqual(attempts.map(({ outcome }) => outcome), ['published']);
});

test('Facebook: a video without text is confirmed by its own ID', async () => {
  const id = await queued(undefined);
  await run(id);
  setState('ready');
  assert.equal(await check(id), 'published');
  assert.equal((await publicationOf(id)).platformPostId, [...meta.videos.keys()][0]);
});

test('Facebook: refused after it was accepted, with a reason, and it can be tried again', async () => {
  for (const state of ['error', 'upload_failed', 'expired']) {
    const id = await queued(`Party ${state}`);
    await run(id);
    setState(state);
    assert.equal(await check(id), 'failed', state);
    const publication = await publicationOf(id);
    assert.equal(publication.error?.code, 'MEDIA_REJECTED');
    assert.match(publication.error!.message!, /Facebook could not prepare this video/);
    assert.doesNotMatch(JSON.stringify(publication), /provider-detail/);
    // A new request is a new video; nothing of the old one is left
    const before = meta.submissions;
    meta.newVideoState = 'ready';
    assert.equal((await schedule(id)).status, 200);
    assert.equal((await publicationOf(id)).providerContainerId, undefined);
    await run(id);
    assert.equal(meta.submissions, before + 1);
    assert.equal(await check(id), 'published');
    meta.reset();
  }
});

test('Facebook: a video that takes very long is never sent again; the user decides', async () => {
  const id = await queued('Party');
  await run(id);
  const checks = publishingConfig.videoCheckDelaysMs.length;
  assert.ok(publishingConfig.videoCheckDelaysMs.reduce((sum, delay) => sum + delay, 0) > 30 * 60_000);
  for (let n = 1; n < checks; n += 1) assert.equal(await check(id), 'checking', `check ${n}`);
  assert.equal(await check(id), 'needs_review');
  assert.match((await publicationOf(id)).error!.message!, /preparing this video for a long time/);
  await recoverPublications();
  assert.equal(await run(id), 'skipped');
  assert.equal(meta.submissions, 1);
});

test('Facebook: no answer to a question, or a strange one, says nothing about the video', async () => {
  const id = await queued('Party');
  await run(id);
  for (let n = 0; n < 5; n += 1) assert.equal(await check(id), 'checking');
  // Late in the wait, when a normal post would long have gone to the user
  setState('something new');
  assert.equal(await check(id), 'checking');
  const [[videoId, video]] = [...meta.videos];
  meta.videos.delete(videoId);
  assert.equal(await check(id), 'checking');
  meta.videos.set(videoId, { ...video, state: 'ready' });
  assert.equal(await check(id), 'published');
  assert.equal(meta.submissions, 1);
});

test('Facebook: an answer lost while sending is not repeated, and settled by the text', async () => {
  const id = await queued('Party');
  meta.newVideoState = 'ready';
  meta.submitReplies.push({ reply: FakePublishing.networkError('ECONNRESET'), takesEffect: true });
  assert.equal(await run(id), 'checking');
  assert.equal((await publicationOf(id)).providerContainerId, undefined);
  assert.equal(await check(id), 'published');
  assert.equal(meta.submissions, 1);
});

test('Facebook: without text and without an answer nobody can know, so the user decides', async () => {
  const id = await queued(undefined);
  meta.submitReplies.push({ reply: FakePublishing.networkError('ECONNRESET'), takesEffect: true });
  await run(id);
  let result = 'checking';
  for (let n = 0; n < 5 && result === 'checking'; n += 1) result = await check(id);
  assert.equal(result, 'needs_review');
  assert.equal(meta.submissions, 1);
});

test('Facebook: problems with the video are explained, passing ones before sending are repeated', async () => {
  for (const [code, words] of [[389, /could not load the video/], [6000, /could not read this video/]] as const) {
    const id = await queued(`Party ${code}`);
    meta.submitReplies.push({ reply: FakePublishing.error(400, code), takesEffect: false });
    assert.equal(await run(id), 'failed');
    assert.match((await publicationOf(id)).error!.message!, words);
  }
  const id = await queued('Limit');
  meta.submitReplies.push({ reply: FakePublishing.error(400, 32), takesEffect: false });
  assert.equal(await run(id), 'retry');
  await Publication.updateMany({ content: id }, { $set: { dueAt: new Date() } });
  assert.equal(await run(id), 'checking');
  assert.equal(meta.videos.size, 1);
});

test('Facebook: a worker that lost its turn still leaves the ID of the video behind', async () => {
  const id = await queued('Party');
  const { _id } = await publicationOf(id);
  const faked = global.fetch;
  global.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const answer = await faked(input, init);
    // Another worker takes over between the answer and saving it
    if (init?.method === 'POST' && String(input).includes('/videos')) await Publication.updateOne({ _id }, { $set: { leaseOwner: 'somebody-else' } });
    return answer;
  }) as typeof fetch;
  try {
    await run(id);
  } finally {
    global.fetch = faked;
  }
  assert.equal((await publicationOf(id)).providerContainerId, [...meta.videos.keys()][0]);
  setState('ready');
  assert.equal(await check(id), 'published');
  assert.equal(meta.submissions, 1);
});

test('Facebook: recovery asks by itself, and only when it is time', async () => {
  const id = await queued('Party');
  await run(id);
  setState('ready');
  await recoverPublications();
  assert.equal((await publicationOf(id)).status, 'publishing');
  await Publication.updateMany({ content: id }, { $set: { leaseExpiresAt: new Date() } });
  await recoverPublications();
  assert.equal((await publicationOf(id)).status, 'published');
});

test('a post cannot be changed, moved or deleted while Facebook prepares its video', async () => {
  const id = await queued('Party');
  await run(id);
  const params = { id };
  const answers = [
    await call('updateContent', { token: owner.token, params, body: { caption: 'New' } }),
    await call('unscheduleContent', { token: owner.token, params }),
    await call('deleteContent', { token: owner.token, params }),
    await start(id),
    await schedule(id),
  ];
  assert.deepEqual(answers.map(({ status }) => status), [409, 409, 409, 409, 409]);
  assert.deepEqual(removed, []);
});

// --- Instagram ----------------------------------------------------------------

test('Instagram: a video becomes a Reel that also shows among the posts', async () => {
  const id = await queued('Party', 'instagram');
  assert.equal(await run(id, 'instagram'), 'published');
  assert.deepEqual(meta.containerRequests, [{ media_type: 'REELS', video_url: (await Media.findOne({ content: id }))!.url, caption: 'Party', share_to_feed: 'true' }]);
  assert.deepEqual(meta.instagramPosts.map(({ text }) => text), ['Party']);
});

test('Instagram: while it is prepared the same container is asked again', async () => {
  const id = await queued('Party', 'instagram');
  meta.newContainerStatus = 'IN_PROGRESS';
  assert.equal(await run(id, 'instagram'), 'retry');
  const publication = await publicationOf(id, 'instagram');
  assert.equal(publication.error?.message, 'Instagram is still preparing the video. Trying again automatically.');
  meta.containers.forEach((container) => { container.status = 'FINISHED'; });
  assert.equal(await again(id), 'published');
  assert.equal(meta.containerRequests.length, 1);
  assert.equal(meta.submissions, 1);
});

test('Instagram: a passing problem gets a new container, a lasting one a reason', async () => {
  const id = await queued('Party', 'instagram');
  meta.newContainerStatus = 'ERROR';
  meta.containerProblem = 2207053;
  assert.equal(await run(id, 'instagram'), 'retry');
  assert.equal((await publicationOf(id, 'instagram')).providerContainerId, undefined);
  meta.containerProblem = 2207026;
  assert.equal(await again(id), 'failed');
  assert.match((await publicationOf(id, 'instagram')).error!.message!, /does not support this kind of video/);
  assert.equal(meta.containerRequests.length, 2);
  assert.equal(meta.submissions, 0);
});

test('both platforms: each has its own result, and the post waits for the slower one', async () => {
  const id = await videoPost('Party');
  assert.equal((await schedule(id, ['facebook', 'instagram'])).status, 200);
  assert.deepEqual([await run(id, 'instagram'), await run(id)], ['published', 'checking']);
  assert.equal(await contentStatus(id), 'publishing');
  setState('error');
  await check(id);
  assert.equal(await contentStatus(id), 'failed');
  assert.equal((await publicationOf(id, 'instagram')).status, 'published');
  // Only the platform that failed is sent again
  meta.newVideoState = 'ready';
  await schedule(id, ['facebook']);
  await run(id);
  await check(id);
  assert.equal(await contentStatus(id), 'published');
  assert.deepEqual([meta.instagramPosts.length, meta.videos.size], [1, 2]);
});
