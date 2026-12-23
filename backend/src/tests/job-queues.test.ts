import assert from 'node:assert/strict';
import { test, describe, before, after } from 'node:test';
import { Types } from 'mongoose';
import {
  createQueue,
  createWorker,
  closeAllQueues,
  healthCheck,
} from '../queues/queue-factory';
import {
  scheduleFacebookInsightsSync,
  initAnalyticsSyncQueue,
} from '../queues/analytics-sync.queue';
import {
  scheduleFacebookCommentsSync,
  initCommentSyncQueue,
} from '../queues/comment-sync.queue';
import {
  addToDeadLetterQueue,
  captureFailedJobs,
  getDeadLetterJobs,
  getDeadLetterStats,
  retryDeadLetterJob,
  initDeadLetterQueue,
} from '../queues/dead-letter.queue';
import {
  getQueueMetrics,
  getSystemMetrics,
  getWorkspaceJobMetrics,
} from '../queues/job-metrics.service';
import {
  checkWorkspaceRateLimit,
  recordJobCreation,
  getWorkspaceRateLimitStatus,
} from '../queues/workspace-rate-limiter';
import { getRedisClient, closeRedisConnection } from '../config/redis';

describe('Job Queue System', () => {
  before(async () => {
    // Connect to Redis
    await getRedisClient();
  });

  after(async () => {
    // Cleanup
    await closeAllQueues();
    await closeRedisConnection();
  });

  test('should create a queue', async () => {
    const queue = createQueue('test-queue');
    assert.ok(queue, 'Queue should be created');
    assert.equal(queue.name, 'test-queue');
  });

  test('should create a worker', async () => {
    let processed = false;
    const worker = createWorker('test-queue', async (job) => {
      processed = true;
      return { success: true };
    });

    assert.ok(worker, 'Worker should be created');

    // Add a job
    const queue = createQueue('test-queue');
    await queue.add('test-job', { data: 'test' });

    // Wait for processing
    await new Promise((resolve) => setTimeout(resolve, 1000));

    assert.ok(processed, 'Job should be processed');
  });

  test('should perform health check', async () => {
    const health = await healthCheck();
    assert.ok(health, 'Health check should return data');
    assert.ok(typeof health.healthy === 'boolean');
    assert.ok(Array.isArray(health.queues));
  });

  test('should schedule analytics sync', async () => {
    initAnalyticsSyncQueue();

    const jobId = await scheduleFacebookInsightsSync({
      contentId: new Types.ObjectId().toString(),
      workspaceId: new Types.ObjectId().toString(),
      delay: 1000,
    });

    assert.ok(jobId, 'Job ID should be returned');
  });

  test('should schedule comment sync', async () => {
    initCommentSyncQueue();

    const jobId = await scheduleFacebookCommentsSync({
      contentId: new Types.ObjectId().toString(),
      workspaceId: new Types.ObjectId().toString(),
      delay: 1000,
    });

    assert.ok(jobId, 'Job ID should be returned');
  });

  test('should add job to dead letter queue', async () => {
    initDeadLetterQueue();

    const dlqJobId = await addToDeadLetterQueue({
      originalQueue: 'test-queue',
      originalJobId: 'test-123',
      originalJobName: 'test-job',
      originalJobData: { test: 'data', workspaceId: 'dlq-workspace' },
      failureReason: 'Test failure',
      attemptsMade: 3,
    });

    assert.ok(dlqJobId, 'DLQ job ID should be returned');

    const stats = await getDeadLetterStats('dlq-workspace');
    assert.ok(stats.total > 0, 'DLQ should have jobs');
  });

  test('should retry job from dead letter queue', async () => {
    initDeadLetterQueue();

    const dlqJobId = await addToDeadLetterQueue({
      originalQueue: 'test-queue',
      originalJobId: 'retry-test-123',
      originalJobName: 'test-job',
      originalJobData: { test: 'retry-data', workspaceId: 'dlq-workspace' },
      failureReason: 'Test failure',
      attemptsMade: 3,
    });

    const result = await retryDeadLetterJob(dlqJobId, 'dlq-workspace');
    assert.ok(result.success, 'Job should be retried successfully');
    assert.ok(result.newJobId, 'New job ID should be returned');
  });

  test('keeps a job that failed for good, once, and can run it again', async () => {
    const workspaceId = `dlq-${new Types.ObjectId()}`;
    let runs = 0;
    captureFailedJobs(
      createWorker('capture-test-queue', async () => {
        runs += 1;
        if (runs <= 2) throw new Error('Still broken');
      })
    );
    await createQueue('capture-test-queue').add('sync', { workspaceId }, { attempts: 2, backoff: { type: 'fixed', delay: 500 } });
    const captured = () => getDeadLetterJobs({ workspaceId });
    const until = async (check: () => Promise<boolean> | boolean, what: string) => {
      for (const end = Date.now() + 5_000; !(await check()); ) {
        assert.ok(Date.now() < end, `Timed out waiting: ${what}`);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    };

    await until(() => runs === 1, 'first attempt');
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal((await captured()).length, 0, 'another attempt is still planned');
    await until(async () => (await captured()).length === 1, 'capture');
    const [job] = await captured();
    assert.deepEqual([job.data.failureReason, job.data.attemptsMade], ['Still broken', 2]);

    assert.equal((await retryDeadLetterJob(job.id!, workspaceId)).success, true);
    await until(() => runs === 3, 'retry');
    assert.equal((await captured()).length, 0);
  });

  test('should get queue metrics', async () => {
    const queue = createQueue('metrics-test-queue');
    await queue.add('test-job', { data: 'test' });

    const metrics = await getQueueMetrics('metrics-test-queue');
    assert.ok(metrics, 'Metrics should be returned');
    assert.equal(metrics.name, 'metrics-test-queue');
    assert.ok(typeof metrics.processingRate === 'number');
    assert.ok(typeof metrics.averageLatency === 'number');
    assert.ok(typeof metrics.failureRate === 'number');
    assert.ok(metrics.jobCounts);
  });

  test('should get system metrics', async () => {
    const metrics = await getSystemMetrics();
    assert.ok(metrics, 'System metrics should be returned');
    assert.ok(typeof metrics.totalJobs === 'number');
    assert.ok(typeof metrics.activeJobs === 'number');
    assert.ok(typeof metrics.healthy === 'boolean');
    assert.ok(Array.isArray(metrics.issues));
  });

  test('should get workspace job metrics', async () => {
    const workspaceId = new Types.ObjectId().toString();

    // Create some jobs for the workspace
    const queue = createQueue('workspace-test-queue');
    await queue.add('test-job', { workspaceId, data: 'test1' });
    await queue.add('test-job', { workspaceId, data: 'test2' });

    const metrics = await getWorkspaceJobMetrics(workspaceId);
    assert.ok(metrics, 'Workspace metrics should be returned');
    assert.ok(typeof metrics.totalJobs === 'number');
    assert.ok(typeof metrics.activeJobs === 'number');
    assert.ok(metrics.byQueue);
  });

  test('should enforce workspace rate limits', async () => {
    const workspaceId = new Types.ObjectId().toString();
    const queueName = 'scheduled-publishing';

    // Check initial limit
    const initialCheck = await checkWorkspaceRateLimit(workspaceId, queueName);
    assert.ok(initialCheck.allowed, 'Should be allowed initially');
    assert.ok(initialCheck.remaining > 0, 'Should have remaining quota');

    // Record job creation
    await recordJobCreation(workspaceId, queueName, 'test-job-1');

    // Check limit again
    const secondCheck = await checkWorkspaceRateLimit(workspaceId, queueName);
    assert.ok(secondCheck.allowed, 'Should still be allowed');
    assert.ok(
      secondCheck.remaining < initialCheck.remaining,
      'Remaining quota should decrease'
    );
  });

  test('should get workspace rate limit status', async () => {
    const workspaceId = new Types.ObjectId().toString();

    const status = await getWorkspaceRateLimitStatus(workspaceId);
    assert.ok(status, 'Rate limit status should be returned');
    assert.ok(status['scheduled-publishing'], 'Should have scheduled-publishing limits');
    assert.ok(status['analytics-sync'], 'Should have analytics-sync limits');
    assert.ok(status['comment-sync'], 'Should have comment-sync limits');

    const publishingStatus = status['scheduled-publishing'];
    assert.ok(typeof publishingStatus.used === 'number');
    assert.ok(typeof publishingStatus.remaining === 'number');
    assert.ok(typeof publishingStatus.limit === 'number');
    assert.ok(publishingStatus.resetAt instanceof Date);
  });

  test('should block when rate limit exceeded', async () => {
    const workspaceId = new Types.ObjectId().toString();
    const queueName = 'scheduled-publishing';

    // Simulate exceeding the limit
    const limit = 100; // Max for scheduled-publishing
    for (let i = 0; i < limit; i++) {
      await recordJobCreation(workspaceId, queueName, `limit-test-${i}`);
    }

    // Should now be blocked
    const check = await checkWorkspaceRateLimit(workspaceId, queueName);
    assert.ok(!check.allowed, 'Should be blocked when limit exceeded');
    assert.equal(check.remaining, 0, 'Should have no remaining quota');
  });

  test('should handle job retry with exponential backoff', async () => {
    const queue = createQueue('retry-test-queue', {
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      },
    });

    let attempts = 0;
    const worker = createWorker('retry-test-queue', async (job) => {
      attempts++;
      if (attempts < 3) {
        throw new Error('Simulated failure');
      }
      return { success: true };
    });

    const job = await queue.add('retry-job', { data: 'test' });

    // Wait for retries
    await new Promise((resolve) => setTimeout(resolve, 5000));

    assert.ok(attempts >= 3, 'Job should be retried multiple times');
  });

  test('should deduplicate jobs with same jobId', async () => {
    const queue = createQueue('dedup-test-queue');
    const workspaceId = new Types.ObjectId().toString();
    const contentId = new Types.ObjectId().toString();
    const jobId = `publish-${workspaceId}-${contentId}`;

    // Add same job twice
    await queue.add('test-job', { workspaceId, contentId }, { jobId });
    await queue.add('test-job', { workspaceId, contentId }, { jobId });

    const jobs = await queue.getJobs(['waiting', 'delayed']);
    const duplicates = jobs.filter((j) => j.id === jobId);

    assert.equal(duplicates.length, 1, 'Should only have one job with the same ID');
  });

  test('should clean up completed jobs based on retention policy', async () => {
    const queue = createQueue('cleanup-test-queue', {
      defaultJobOptions: {
        removeOnComplete: {
          age: 1, // 1 second
          count: 10,
        },
      },
    });

    const worker = createWorker('cleanup-test-queue', async (job) => {
      return { success: true };
    });

    // Add and complete jobs
    for (let i = 0; i < 15; i++) {
      await queue.add('test-job', { index: i });
    }

    // Wait for processing and cleanup
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const completedJobs = await queue.getJobs(['completed']);
    assert.ok(
      completedJobs.length <= 10,
      'Should clean up old completed jobs'
    );
  });
});
