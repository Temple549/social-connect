import { Job, Queue, UnrecoverableError } from 'bullmq';
import { Types } from 'mongoose';
import { log } from '../config/logger';
import type { Platform } from '../contracts';
import { AppError } from '../errors';
import { createQueue, createWorker } from './queue-factory';
import type { JobName, QueueName } from './queue-names';

export interface EngagementJobData {
  contentId: string;
  workspaceId: string;
  platform: Platform;
}

type Sync = (contentId: Types.ObjectId, workspaceId: Types.ObjectId, platform: Platform) => Promise<unknown>;

/**
 * A queue that reads one kind of engagement for one published post per job. When jobs are
 * due is decided in engagement-sync.service.ts, not here.
 */
export function defineEngagementQueue(queueName: QueueName, jobName: JobName, sync: Sync) {
  const queue = (): Queue<EngagementJobData> =>
    createQueue<EngagementJobData>(queueName, {
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: { age: 86_400 * 3, count: 5_000 },
        removeOnFail: { age: 86_400 * 7, count: 1_000 },
      },
    });

  async function process(job: Job<EngagementJobData>): Promise<string> {
    if (job.name !== jobName) {
      log.warn('Ignored an outdated job', { queue: queueName, jobId: job.id, jobName: job.name });
      return 'skipped';
    }
    const { contentId, workspaceId, platform } = job.data;
    try {
      await sync(new Types.ObjectId(contentId), new Types.ObjectId(workspaceId), platform);
      return 'synced';
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      // The post is gone, or its account is disconnected, expired or lacks the permission.
      // The user sees that on the Accounts page; a failed job would add nothing.
      if ([403, 404, 409].includes(error.status)) return 'skipped';
      if (error.status === 429 || error.status >= 500) throw error;
      throw new UnrecoverableError(error.message);
    }
  }

  return {
    queue,
    startWorker(): void {
      createWorker<EngagementJobData>(queueName, process, {
        concurrency: 5,
        // Stay well inside Meta's limits
        limiter: { max: 30, duration: 60_000 },
      });
      // Before R4 every post had jobs that repeated for ever. Their times are in MongoDB now.
      void removeRepeatingJobs(queue()).catch((error: unknown) => {
        log.warn('Old repeating jobs could not be removed', {
          queue: queueName,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      });
    },
    async schedule(data: EngagementJobData): Promise<string> {
      // Requests for the same post within a minute become one job.
      const job = await queue().add(jobName, data, {
        jobId: `${jobName}-${data.platform}-${data.contentId}-${Math.floor(Date.now() / 60_000)}`,
      });
      return job.id!;
    },
  };
}

async function removeRepeatingJobs(queue: Queue): Promise<void> {
  for (const { key } of await queue.getRepeatableJobs()) {
    await queue.removeRepeatableByKey(key);
  }
}
