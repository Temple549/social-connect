import { Queue, Job, QueueEvents } from 'bullmq';
import { createQueue, createWorker } from './queue-factory';
import { QUEUE_NAMES, JOB_NAMES } from './queue-names';
import { log } from '../config/logger';
import { belongsToWorkspace, WORKSPACE_JOB_SCAN_LIMIT } from './workspace-jobs';

/**
 * Job data for failed jobs in the dead letter queue
 */
export interface DeadLetterJobData {
  originalQueue: string;
  originalJobId: string;
  originalJobName: string;
  originalJobData: any;
  failureReason: string;
  failedAt: Date;
  attemptsMade: number;
  stackTrace?: string;
}

let deadLetterQueue: Queue<DeadLetterJobData>;
let queueEventsMap = new Map<string, QueueEvents>();

/**
 * Initialize the dead letter queue
 */
export function initDeadLetterQueue(): Queue<DeadLetterJobData> {
  if (deadLetterQueue) {
    return deadLetterQueue;
  }

  deadLetterQueue = createQueue<DeadLetterJobData>(QUEUE_NAMES.DEAD_LETTER, {
    defaultJobOptions: {
      attempts: 1, // Dead letter queue jobs don't retry
      removeOnComplete: false, // Keep all completed DLQ jobs
      removeOnFail: false, // Keep all failed DLQ jobs
    },
  });

  return deadLetterQueue;
}

/**
 * Initialize the dead letter queue worker
 * This worker processes failed jobs and logs them for manual review
 */
export function initDeadLetterWorker(): void {
  createWorker<DeadLetterJobData>(
    QUEUE_NAMES.DEAD_LETTER,
    async (job) => {
      log.error('Dead letter queue: Job permanently failed', {
        originalQueue: job.data.originalQueue,
        originalJobId: job.data.originalJobId,
        originalJobName: job.data.originalJobName,
        failureReason: job.data.failureReason,
        failedAt: job.data.failedAt,
        attemptsMade: job.data.attemptsMade,
        originalData: job.data.originalJobData,
      });

      // Here you could:
      // - Send alerts to monitoring systems (e.g., Sentry, DataDog)
      // - Notify administrators via email/Slack
      // - Store in a dedicated failure tracking database
      // - Trigger incident response workflows
    },
    {
      concurrency: 1, // Process DLQ jobs sequentially
    }
  );

  log.info('Dead letter queue worker initialized');
}

/**
 * Add a failed job to the dead letter queue
 */
export async function addToDeadLetterQueue(data: {
  originalQueue: string;
  originalJobId: string;
  originalJobName: string;
  originalJobData: any;
  failureReason: string;
  attemptsMade: number;
  stackTrace?: string;
}): Promise<string> {
  const queue = initDeadLetterQueue();

  const job = await queue.add(
    JOB_NAMES.FAILED_JOB,
    {
      ...data,
      failedAt: new Date(),
    },
    {
      jobId: `dlq-${data.originalQueue}-${data.originalJobId}`,
    }
  );

  log.warn('Job added to dead letter queue', {
    dlqJobId: job.id,
    originalQueue: data.originalQueue,
    originalJobId: data.originalJobId,
    failureReason: data.failureReason,
  });

  return job.id!;
}

/**
 * Manually retry a workspace's job from the dead letter queue
 */
export async function retryDeadLetterJob(
  dlqJobId: string,
  workspaceId: string
): Promise<{ success: boolean; newJobId?: string; error?: string }> {
  const queue = initDeadLetterQueue();

  try {
    const job = await queue.getJob(dlqJobId);
    if (!job || !belongsToWorkspace(job.data, workspaceId)) {
      return { success: false, error: 'Dead letter job not found' };
    }

    const data = job.data;

    // Get the original queue
    const { getQueue } = await import('./queue-factory.js');
    const originalQueue = getQueue(data.originalQueue);

    if (!originalQueue) {
      return { success: false, error: `Original queue '${data.originalQueue}' not found` };
    }

    // Re-add the job to the original queue
    const newJob = await originalQueue.add(data.originalJobName, data.originalJobData, {
      attempts: 3, // Give it another chance with retries
    });

    // Remove the job from DLQ
    await job.remove();

    log.info('Dead letter job manually retried', {
      dlqJobId,
      originalQueue: data.originalQueue,
      newJobId: newJob.id,
    });

    return { success: true, newJobId: newJob.id };
  } catch (error) {
    log.error('Failed to retry dead letter job', {
      dlqJobId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get a workspace's jobs in the dead letter queue
 */
export async function getDeadLetterJobs(options: {
  workspaceId: string;
  start?: number;
  end?: number;
}): Promise<Array<Job<DeadLetterJobData>>> {
  const queue = initDeadLetterQueue();
  const { workspaceId, start = 0, end = 99 } = options;

  const jobs = await queue.getJobs(
    ['waiting', 'active', 'completed', 'failed'],
    0,
    WORKSPACE_JOB_SCAN_LIMIT - 1
  );
  return (jobs as Array<Job<DeadLetterJobData>>)
    .filter((job) => job && belongsToWorkspace(job.data, workspaceId))
    .slice(start, end + 1);
}

/**
 * Get a workspace's dead letter queue statistics
 */
export async function getDeadLetterStats(workspaceId: string): Promise<{
  total: number;
  byQueue: Record<string, number>;
  byJobName: Record<string, number>;
  recent: Array<{
    jobId: string;
    originalQueue: string;
    originalJobName: string;
    failureReason: string;
    failedAt: Date;
  }>;
}> {
  const jobs = await getDeadLetterJobs({
    workspaceId,
    start: 0,
    end: WORKSPACE_JOB_SCAN_LIMIT - 1,
  });

  const byQueue: Record<string, number> = {};
  const byJobName: Record<string, number> = {};

  for (const job of jobs) {
    const queueName = job.data.originalQueue;
    const jobName = job.data.originalJobName;

    byQueue[queueName] = (byQueue[queueName] || 0) + 1;
    byJobName[jobName] = (byJobName[jobName] || 0) + 1;
  }

  const recent = jobs
    .slice(0, 10)
    .map((job) => ({
      jobId: job.id!,
      originalQueue: job.data.originalQueue,
      originalJobName: job.data.originalJobName,
      failureReason: job.data.failureReason,
      failedAt: job.data.failedAt,
    }));

  return {
    total: jobs.length,
    byQueue,
    byJobName,
    recent,
  };
}

/**
 * Setup event listeners for all queues to automatically move failed jobs to DLQ
 */
export async function setupDeadLetterQueueListeners(queueNames: string[]): Promise<void> {
  const { getRedisConnectionConfig } = await import('../config/redis.js');
  
  for (const queueName of queueNames) {
    // Skip the dead letter queue itself
    if (queueName === QUEUE_NAMES.DEAD_LETTER) {
      continue;
    }

    const queueEvents = new QueueEvents(queueName, {
      connection: getRedisConnectionConfig(),
    });

    queueEvents.on('failed', async ({ jobId, failedReason }) => {
      try {
        const { getQueue } = await import('./queue-factory.js');
        const queue = getQueue(queueName);

        if (!queue) {
          return;
        }

        const job = await queue.getJob(jobId);

        if (!job) {
          return;
        }

        // Only move to DLQ if all retry attempts are exhausted
        if (job.attemptsMade >= (job.opts.attempts || 3)) {
          await addToDeadLetterQueue({
            originalQueue: queueName,
            originalJobId: jobId,
            originalJobName: job.name || 'unknown',
            originalJobData: job.data,
            failureReason: failedReason,
            attemptsMade: job.attemptsMade,
            stackTrace: job.stacktrace?.join('\n'),
          });
        }
      } catch (error) {
        log.error('Failed to move job to dead letter queue', {
          queueName,
          jobId,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    });

    queueEventsMap.set(queueName, queueEvents);
    log.info('Dead letter queue listener setup for queue', { queueName });
  }
}

/**
 * Close all dead letter queue event listeners
 */
export async function closeDeadLetterQueueListeners(): Promise<void> {
  for (const [queueName, queueEvents] of queueEventsMap.entries()) {
    await queueEvents.close();
    log.info('Dead letter queue listener closed', { queueName });
  }
  queueEventsMap.clear();
}

/**
 * Get dead letter queue
 */
export function getDeadLetterQueue(): Queue<DeadLetterJobData> {
  return deadLetterQueue || initDeadLetterQueue();
}
