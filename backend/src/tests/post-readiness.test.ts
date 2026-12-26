/**
 * Scheduling only what can be published, through the real API, MongoDB and Redis.
 * Meta and Cloudinary are replaced.
 */
import './support/own-redis-db-readiness';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import app from '../app';
import cloudinary from '../config/cloudinary';
import { closeRedisConnection, getRedisClient } from '../config/redis';
import type { Platform } from '../contracts';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { Publication } from '../models/Publication';
import { closeAllQueues } from '../queues/queue-factory';
import { createMedia } from '../services/media.service';
import { createSocialAccount } from '../services/meta.service';
import { runPublication } from '../services/publication-orchestrator.service';
import type { StoredPublication } from '../services/PublicationService';
import { createContractClient } from './support/contract-client';
import { FakePublishing } from './support/fake-publishing';
import { jpeg, png } from './support/image-files';
import { connectTestDatabase } from './support/test-environment';

const HOUR = 3_600_000;
const meta = new FakePublishing();
let server: Server;
let baseUrl: string;
const call = createContractClient(() => baseUrl);
interface Person { token: string; accounts: Record<Platform, string> }
let owner: Person;
let stranger: Person;
let destroyed: string[] = [];
let destroyFails = false;
/** Files sent to Cloudinary. */
let uploads = 0;
const realUpload = cloudinary.uploader.upload_stream;
const realDestroy = cloudinary.uploader.destroy;

async function signUp(label: string): Promise<Person> {
  const { body } = await call('register', {
    body: { email: `${label}-${new Types.ObjectId()}@example.test`, password: 'Password123', firstName: 'R', lastName: 'T', workspaceName: label },
  });
  const accounts = {} as Record<Platform, string>;
  for (const platform of ['facebook', 'instagram'] as const) {
    accounts[platform] = (await createSocialAccount(body.data.workspace.id, {
      platform, platformAccountId: `${platform}-${label}`, accountName: label, pageId: `page-${label}`, pageAccessToken: 'secret-token', instagramAccount: null,
    } as Parameters<typeof createSocialAccount>[1])).id;
  }
  return { token: body.data.accessToken, accounts };
}

const draft = async (caption?: string) =>
  (await call('createContent', { token: owner.token, body: { caption } })).body.data.id as string;
async function upload(id: string, file: Buffer = jpeg(1080, 1080), type = 'image/jpeg') {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file)], { type }), 'photo');
  return call('uploadMedia', { token: owner.token, params: { id }, form });
}
/** Add an image without the upload endpoint, which allows only 20 uploads in 10 minutes. */
async function attach(id: string, changes: object = {}): Promise<string> {
  const { workspace, createdBy } = (await Content.findById(id).lean())!;
  const media = await createMedia({
    contentId: new Types.ObjectId(id), workspaceId: workspace, uploadedBy: createdBy, type: 'image', url: 'https://res.cloudinary.com/x/a',
    publicId: `attached-${new Types.ObjectId()}`, fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1_000, width: 1080, height: 1080, ...changes,
  });
  return media.id.toString();
}
const schedule = (id: string, platforms: Platform[], scheduledAt = new Date(Date.now() + HOUR).toISOString(), person = owner) =>
  call('scheduleContent', {
    token: person.token, params: { id },
    body: { scheduledAt, targets: platforms.map((platform) => ({ platform, socialAccountId: person.accounts[platform] })) },
  });
const codes = (result: Awaited<ReturnType<typeof schedule>>) =>
  result.body.error.data?.issues?.map((issue: any) => `${issue.platform} ${issue.severity} ${issue.code}`);
const statusOf = async (id: string) => (await Content.findById(id).lean())?.status;

before(async () => {
  await connectTestDatabase('socialconnect_readiness_test');
  await mongoose.connection.dropDatabase();
  await Promise.all([Content.init(), Media.init(), Publication.init()]);
  await (await getRedisClient()).flushdb();
  cloudinary.uploader.upload_stream = ((_options: unknown, done: Function) => ({
    end: (file: Buffer) => {
      uploads += 1;
      done(undefined, { secure_url: `https://res.cloudinary.com/x/${uploads}`, public_id: `asset-${uploads}`, format: 'jpg', bytes: file.length, width: 1, height: 1 });
    },
  })) as unknown as typeof realUpload;
  cloudinary.uploader.destroy = (async (publicId: string) => {
    if (destroyFails) throw new Error('Cloudinary is down');
    destroyed.push(publicId);
    return { result: 'ok' };
  }) as unknown as typeof realDestroy;
  meta.install();
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
  owner = await signUp('owner');
  stranger = await signUp('stranger');
});

beforeEach(() => {
  meta.reset();
  destroyed = [];
  destroyFails = false;
});

after(async () => {
  meta.uninstall();
  cloudinary.uploader.upload_stream = realUpload;
  cloudinary.uploader.destroy = realDestroy;
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('an upload records the size people see', async () => {
  const id = await draft('x');
  const upright = await upload(id, jpeg(4000, 3000, 6));
  assert.deepEqual([upright.status, upright.body.data.width, upright.body.data.height], [201, 3000, 4000]);
  const [listed] = (await call('listMedia', { token: owner.token, params: { id } })).body.data;
  assert.deepEqual([listed.width, listed.height], [3000, 4000]);
  const unreadable = await upload(await draft('x'), Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  assert.deepEqual([unreadable.status, unreadable.body.data.width], [201, null]);
});

test('a post that cannot be published is refused with reasons, and nothing changes', async () => {
  const cases: Array<[prepare: () => Promise<string>, platforms: Platform[], expected: string[]]> = [
    [() => draft(), ['facebook'], ['facebook stop EMPTY_POST']],
    [() => draft('Text'), ['instagram'], ['instagram stop IMAGE_REQUIRED']],
    [async () => { const id = await draft('Text'); await attach(id, { mimeType: 'image/png' }); return id; }, ['facebook', 'instagram'], ['instagram stop FORMAT_NOT_SUPPORTED']],
    [async () => { const id = await draft('Text'); await upload(id, jpeg(4000, 3000, 6)); return id; }, ['instagram'], ['instagram stop SHAPE_NOT_SUPPORTED']],
    [async () => { const id = await draft('Text'); await attach(id); await attach(id); return id; }, ['facebook', 'instagram'], ['facebook stop TOO_MANY_FILES', 'instagram stop TOO_MANY_FILES']],
  ];
  for (const [prepare, platforms, expected] of cases) {
    const id = await prepare();
    for (const when of ['now', undefined]) {
      const result = await schedule(id, platforms, when);
      assert.equal(result.status, 400, expected.join());
      assert.deepEqual(codes(result), expected);
      assert.match(result.body.error.message, /Instagram|Facebook/, 'the message alone is useful too');
    }
    assert.equal(await statusOf(id), 'draft');
    assert.equal(await Publication.countDocuments({ content: id }), 0);
  }
  assert.equal(meta.calls.length, 0);
});

test('one platform that does not fit stops both, and the other alone still works', async () => {
  const id = await draft('Text only');
  assert.deepEqual(codes(await schedule(id, ['facebook', 'instagram'])), ['instagram stop IMAGE_REQUIRED']);
  assert.equal((await schedule(id, ['facebook'])).status, 200);
});

test('a warning does not stop a post', async () => {
  const id = await draft('Small');
  await attach(id, { width: 200, height: 200 });
  assert.equal((await schedule(id, ['facebook', 'instagram'])).status, 200);
});

test('a scheduled or published post cannot be changed until its schedule is cancelled', async () => {
  const id = await draft('Fixed');
  const mediaId = await attach(id);
  const params = { contentId: id, mediaId };
  assert.equal((await schedule(id, ['instagram'])).status, 200);

  const attempts = async () => [
    await call('deleteMedia', { token: owner.token, params }),
    await upload(id),
    await call('updateContent', { token: owner.token, params: { id }, body: { caption: 'Other' } }),
  ];
  const assetsBefore = await Media.countDocuments({});
  for (const result of await attempts()) {
    assert.equal(result.status, 409);
    assert.match(result.body.error.message, /[Cc]ancel the schedule/);
  }
  assert.equal(await Media.countDocuments({}), assetsBefore);
  assert.equal(destroyed.length, 1, 'only the refused upload was cleaned up');

  await call('unscheduleContent', { token: owner.token, params: { id } });
  assert.equal((await call('updateContent', { token: owner.token, params: { id }, body: { caption: 'Other' } })).status, 200);
  assert.equal((await call('deleteMedia', { token: owner.token, params })).status, 200);

  await Content.updateOne({ _id: id }, { $set: { status: 'published' } });
  assert.deepEqual((await attempts()).map(({ status }) => status).slice(1), [409, 409]);
});

test('removing the image and scheduling at the same moment never does both', async () => {
  for (let round = 0; round < 10; round += 1) {
    const id = await draft(`Race ${round}`);
    const mediaId = await attach(id);
    const [removed, scheduled] = await Promise.all([
      call('deleteMedia', { token: owner.token, params: { contentId: id, mediaId } }),
      schedule(id, ['instagram']),
    ]);
    assert.deepEqual([removed.status, scheduled.status].sort(), removed.status === 200 ? [200, 400] : [200, 409], `round ${round}`);
    assert.equal(await Media.countDocuments({ content: id }), scheduled.status === 200 ? 1 : 0);
  }
});

test('adding a second image and scheduling at the same moment never does both', async () => {
  for (let round = 0; round < 10; round += 1) {
    const id = await draft(`Second ${round}`);
    await attach(id);
    const [added, scheduled] = await Promise.all([attach(id).then(() => 201, (error) => error.status), schedule(id, ['instagram'])]);
    assert.deepEqual([added, scheduled.status], added === 201 ? [201, 400] : [409, 200], `round ${round}`);
    assert.equal(await Media.countDocuments({ content: id }), added === 201 ? 2 : 1);
  }
});

test('a caption cannot change once the post was scheduled a moment before', async () => {
  const id = await draft('Checked text');
  const real = Content.findOneAndUpdate;
  let scheduled: Awaited<ReturnType<typeof schedule>> | undefined;
  // Schedule exactly between the moment the edit reads the post and the moment it writes
  (Content as any).findOneAndUpdate = (...args: Parameters<typeof real>) => {
    Content.findOneAndUpdate = real;
    return schedule(id, ['facebook']).then((result) => {
      scheduled = result;
      return real.apply(Content, args);
    });
  };
  const edited = await call('updateContent', { token: owner.token, params: { id }, body: { caption: '' } });
  assert.deepEqual([scheduled?.status, edited.status], [200, 409]);
  assert.equal((await Content.findById(id).lean())?.caption, 'Checked text');
});

test('a removed image stays removed even if Cloudinary does not answer', async () => {
  const id = await draft('x');
  const mediaId = await attach(id);
  destroyFails = true;
  assert.equal((await call('deleteMedia', { token: owner.token, params: { contentId: id, mediaId } })).status, 200);
  assert.deepEqual((await call('listMedia', { token: owner.token, params: { id } })).body.data, []);
});

test('another workspace cannot schedule, add or remove', async () => {
  const id = await draft('Private');
  const mediaId = await attach(id);
  assert.equal((await schedule(id, ['facebook'], 'now', stranger)).status, 404);
  assert.equal((await call('deleteMedia', { token: stranger.token, params: { contentId: id, mediaId } })).status, 404);
  assert.equal((await call('updateContent', { token: stranger.token, params: { id }, body: { caption: 'x' } })).status, 404);
  assert.equal(await Media.countDocuments({ content: id }), 1);
});

test('the worker checks once more, so an older post fails with the reason and is not sent', async () => {
  const id = await draft('Scheduled before the checks');
  await attach(id);
  assert.equal((await schedule(id, ['facebook', 'instagram'], 'now')).status, 200);
  await Media.updateMany({ content: id }, { $set: { mimeType: 'image/png' } });
  for (const [platform, status, code] of [['instagram', 'failed', 'FORMAT_NOT_SUPPORTED'], ['facebook', 'published', undefined]] as const) {
    const publication = (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
    await runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
    const after = (await Publication.findById(publication._id).lean())!;
    assert.deepEqual([after.status, after.error?.code], [status, code]);
  }
  assert.equal(meta.instagramPosts.length, 0);

  // Images from before R5.1 have no size. That is a warning, so they still go out.
  const older = await draft('Older image');
  await attach(older);
  await Media.updateMany({ content: older }, { $unset: { width: 1, height: 1 } });
  assert.equal((await schedule(older, ['instagram'], 'now')).status, 200);
});

// --- The Instagram copy (R5.2) -------------------------------------------------

/** A post with one photo that Instagram refuses, in a workspace of its own so upload limits do not add up. */
async function tallPhoto(changes: object = {}) {
  owner = await signUp('fit');
  const id = await draft('Photo');
  const mediaId = await attach(id, { width: 3000, height: 4000, url: 'https://res.cloudinary.com/x/original', ...changes });
  return { id, mediaId, params: { contentId: id, mediaId } };
}
function saveCopy(params: { contentId: string; mediaId: string }, file: Buffer = jpeg(1440, 1800), person = owner) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), 'copy.jpg');
  return call('saveInstagramCopy', { token: person.token, params, form });
}
const removeCopy = (params: { contentId: string; mediaId: string }, person = owner) =>
  call('removeInstagramCopy', { token: person.token, params });
const assetOf = (url: string) => `asset-${url.split('/').at(-1)}`;
async function publish(id: string, platform: Platform) {
  const publication = (await Publication.findOne({ content: id, platform }).lean<StoredPublication>())!;
  return runPublication({ publicationId: publication._id, workspaceId: publication.workspace, operationId: publication.operationId! });
}

test('with a copy a refused photo goes to Instagram, and Facebook gets the original', async () => {
  const { id, params } = await tallPhoto();
  assert.deepEqual(codes(await schedule(id, ['facebook', 'instagram'])), ['instagram stop SHAPE_NOT_SUPPORTED']);

  const saved = await saveCopy(params);
  assert.equal(saved.status, 200);
  const { url, width, height, size } = saved.body.data.instagram;
  assert.deepEqual([width, height, size], [1440, 1800, jpeg(1440, 1800).length]);
  assert.deepEqual([saved.body.data.width, saved.body.data.height], [3000, 4000], 'the original is unchanged');
  assert.deepEqual((await call('listMedia', { token: owner.token, params: { id } })).body.data[0].instagram, saved.body.data.instagram);

  assert.equal((await schedule(id, ['facebook', 'instagram'], 'now')).status, 200);
  assert.deepEqual([await publish(id, 'facebook'), await publish(id, 'instagram')], ['published', 'published']);
  assert.deepEqual(meta.images, { facebook: ['https://res.cloudinary.com/x/original'], instagram: [url] });
});

test('a copy can be made of a JPEG or PNG only', async () => {
  const fitted = await tallPhoto({ mimeType: 'image/png', width: 1200, height: 900 });
  assert.equal((await saveCopy(fitted.params, jpeg(1200, 900))).status, 200);
  assert.equal((await schedule(fitted.id, ['instagram'])).status, 200);
  for (const changes of [{ mimeType: 'image/gif' }, { mimeType: 'image/webp' }, { type: 'video', mimeType: 'video/mp4' }]) {
    const { params, mediaId } = await tallPhoto(changes);
    assert.equal((await saveCopy(params)).status, 400, JSON.stringify(changes));
    assert.equal((await Media.findById(mediaId).lean())?.instagram, undefined);
  }
});

test('the server judges the copy itself and stores nothing that does not fit', async () => {
  const { params, mediaId } = await tallPhoto();
  const files = [jpeg(3000, 4000), jpeg(4000, 3000, 6), png(1080, 1080), Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<svg/>')];
  const before = uploads;
  for (const [index, file] of files.entries()) assert.equal((await saveCopy(params, file)).status, 400, `file ${index}`);
  assert.equal(uploads, before, 'nothing was sent to Cloudinary');
  assert.equal((await Media.findById(mediaId).lean())?.instagram, undefined);
});

test('a replaced or removed copy leaves no file behind', async () => {
  const { id, params } = await tallPhoto();
  const first = (await saveCopy(params)).body.data.instagram.url;
  const second = (await saveCopy(params, jpeg(1080, 1080))).body.data.instagram.url;
  assert.deepEqual(destroyed, [assetOf(first)]);

  const removed = await removeCopy(params);
  assert.deepEqual([removed.status, removed.body.data.instagram], [200, null]);
  assert.deepEqual(destroyed, [assetOf(first), assetOf(second)]);
  assert.equal((await removeCopy(params)).status, 404);
  assert.deepEqual(codes(await schedule(id, ['instagram'])), ['instagram stop SHAPE_NOT_SUPPORTED']);

  destroyed = [];
  const third = (await saveCopy(params)).body.data.instagram.url;
  assert.equal((await call('deleteMedia', { token: owner.token, params })).status, 200);
  assert.ok(destroyed.includes(assetOf(third)) && destroyed.length === 2, 'the original and its copy');

  destroyed = [];
  const other = await tallPhoto();
  const fourth = (await saveCopy(other.params)).body.data.instagram.url;
  assert.equal((await call('deleteContent', { token: owner.token, params: { id: other.id } })).status, 200);
  assert.ok(destroyed.includes(assetOf(fourth)) && destroyed.length === 2);

  destroyFails = true;
  const last = await tallPhoto();
  await saveCopy(last.params);
  assert.equal((await saveCopy(last.params)).status, 200, 'an old file that cannot be deleted is only logged');
});

test('copies saved at the same moment leave one, and one file', async () => {
  const { params, mediaId } = await tallPhoto();
  const results = await Promise.all([1080, 1200, 1300, 1440].map((width) => saveCopy(params, jpeg(width, width))));
  assert.deepEqual(results.map(({ status }) => status), [200, 200, 200, 200]);
  const kept = (await Media.findById(mediaId).lean())!.instagram!.publicId;
  const made = results.map(({ body }) => assetOf(body.data.instagram.url));
  assert.deepEqual([...destroyed, kept].sort(), made.sort());
});

test('a scheduled post keeps its copy, also at the very moment of scheduling', async () => {
  const { id, params } = await tallPhoto();
  await saveCopy(params);
  assert.equal((await schedule(id, ['instagram'])).status, 200);
  assert.equal((await removeCopy(params)).status, 409);
  assert.equal((await saveCopy(params)).status, 409);
  assert.equal(destroyed.length, 1, 'only the refused file was cleaned up');

  for (let round = 0; round < 8; round += 1) {
    const race = await tallPhoto();
    await saveCopy(race.params);
    const [removed, scheduled] = await Promise.all([removeCopy(race.params), schedule(race.id, ['instagram'])]);
    assert.deepEqual([removed.status, scheduled.status], removed.status === 200 ? [200, 400] : [409, 200], `round ${round}`);
  }
});

test('a copy belongs to one workspace, post and picture', async () => {
  const { params } = await tallPhoto();
  const otherPost = await draft('Other');
  const before = uploads;
  assert.equal((await saveCopy(params, undefined, stranger)).status, 404);
  assert.equal((await saveCopy({ ...params, contentId: otherPost })).status, 404);
  assert.equal(uploads, before);
  await saveCopy(params);
  assert.equal((await removeCopy(params, stranger)).status, 404);
  assert.equal((await removeCopy({ ...params, contentId: otherPost })).status, 404);
  assert.equal(destroyed.length, 0);
});
