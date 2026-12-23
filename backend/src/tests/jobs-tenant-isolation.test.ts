import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { closeRedisConnection } from '../config/redis';
import env from '../config/env';
import { Workspace } from '../models/Workspace';
import { addToDeadLetterQueue, initDeadLetterQueue } from '../queues/dead-letter.queue';
import { closeAllQueues } from '../queues/queue-factory';
import { JOB_NAMES, QUEUE_NAMES } from '../queues/queue-names';
import { initScheduledPublishingQueue } from '../queues/scheduled-publishing.queue';
import jobsRouter from '../routes/jobs.routes';
import { connectTestDatabase } from './support/test-environment';

const ownerA = new Types.ObjectId();
const ownerB = new Types.ObjectId();
const queueName = QUEUE_NAMES.SCHEDULED_PUBLISHING;
const createdJobIds: string[] = [];
const createdDeadLetterIds: string[] = [];
let workspaceA: string;
let workspaceB: string;
let jobA: string;
let jobB: string;
let deadLetterA: string;
let deadLetterB: string;
let server: Server;
let baseUrl: string;

async function call(owner: Types.ObjectId, path: string, method = 'GET') {
  const token = jwt.sign({ sub: owner.toString() }, env.JWT_ACCESS_SECRET, { algorithm: 'HS256' });
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
  return { status: response.status, text: await response.text() };
}

async function seedJob(workspaceId: string): Promise<string> {
  const contentId = new Types.ObjectId().toString();
  const job = await initScheduledPublishingQueue().add(
    JOB_NAMES.PUBLISH_PUBLICATION,
    { contentId, workspaceId, publicationId: new Types.ObjectId().toString(), operationId: 'isolation' },
    { delay: 3_600_000, jobId: `isolation-${workspaceId}` }
  );
  createdJobIds.push(job.id!);
  return job.id!;
}

async function seedDeadLetter(workspaceId: string): Promise<string> {
  const id = await addToDeadLetterQueue({
    originalQueue: queueName,
    originalJobId: `isolation-dead-${workspaceId}`,
    originalJobName: JOB_NAMES.PUBLISH_PUBLICATION,
    originalJobData: { contentId: new Types.ObjectId().toString(), workspaceId },
    failureReason: `failure-${workspaceId}`,
    attemptsMade: 3,
  });
  createdDeadLetterIds.push(id);
  return id;
}

before(async () => {
  await connectTestDatabase();
  workspaceA = (await Workspace.create({ name: 'Jobs A', owner: ownerA }))._id.toString();
  workspaceB = (await Workspace.create({ name: 'Jobs B', owner: ownerB }))._id.toString();
  jobA = await seedJob(workspaceA);
  jobB = await seedJob(workspaceB);
  deadLetterA = await seedDeadLetter(workspaceA);
  deadLetterB = await seedDeadLetter(workspaceB);

  const app = express();
  app.use('/jobs', jobsRouter);
  server = await new Promise<Server>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}/jobs`;
});

after(async () => {
  for (const id of createdJobIds) await initScheduledPublishingQueue().remove(id);
  for (const id of createdDeadLetterIds) await initDeadLetterQueue().remove(id);
  await Workspace.deleteMany({ owner: { $in: [ownerA, ownerB] } });
  await new Promise((resolve) => server.close(resolve));
  await closeAllQueues();
  await closeRedisConnection();
  await mongoose.disconnect();
});

test('job lists contain only the caller\'s workspace', async () => {
  const response = await call(ownerA, `/queues/${queueName}/jobs?status=delayed`);
  assert.equal(response.status, 200);
  assert.ok(response.text.includes(jobA));
  assert.ok(!response.text.includes(workspaceB));
});

test('another workspace\'s job looks the same as a missing job', async () => {
  const own = await call(ownerA, `/queues/${queueName}/jobs/${jobA}`);
  const foreign = await call(ownerA, `/queues/${queueName}/jobs/${jobB}`);
  const missing = await call(ownerA, `/queues/${queueName}/jobs/does-not-exist`);
  assert.equal(own.status, 200);
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign, missing);
});

test('dead-letter jobs cannot be read through the generic queue routes', async () => {
  const foreign = await call(ownerA, `/queues/${QUEUE_NAMES.DEAD_LETTER}/jobs/${deadLetterB}`);
  assert.equal(foreign.status, 404);
  const own = await call(ownerA, `/queues/${QUEUE_NAMES.DEAD_LETTER}/jobs/${deadLetterA}`);
  assert.equal(own.status, 200);
});

test('dead-letter lists and statistics are workspace-scoped', async () => {
  for (const path of ['/dead-letter', '/dead-letter/jobs']) {
    const response = await call(ownerA, path);
    assert.equal(response.status, 200);
    assert.ok(response.text.includes(workspaceA), path);
    assert.ok(!response.text.includes(workspaceB), path);
  }
});

test('a dead-letter job from another workspace cannot be retried', async () => {
  const foreign = await call(ownerA, `/dead-letter/${deadLetterB}/retry`, 'POST');
  const missing = await call(ownerA, '/dead-letter/does-not-exist/retry', 'POST');
  assert.deepEqual(foreign, missing);
  assert.ok(await initDeadLetterQueue().getJob(deadLetterB), 'job must stay in the queue');
});

test('workspace metrics and rate limits are available to the owner', async () => {
  for (const path of ['/workspace', '/workspace/rate-limits']) {
    assert.equal((await call(ownerA, path)).status, 200, path);
  }
});

test('system-wide endpoints require a configured operator', async () => {
  const paths = ['/health', '/metrics', '/queues', `/queues/${queueName}`];
  for (const path of paths) {
    assert.equal((await call(ownerA, path)).status, 403, path);
  }

  process.env.OPERATOR_USER_IDS = ` ${ownerB.toString()} , `;
  try {
    assert.equal((await call(ownerA, '/metrics')).status, 403);
    for (const path of paths) {
      assert.equal((await call(ownerB, path)).status, 200, path);
    }
  } finally {
    process.env.OPERATOR_USER_IDS = '';
  }
});

test('job endpoints reject unauthenticated requests', async () => {
  assert.equal((await fetch(`${baseUrl}/workspace`)).status, 401);
});
