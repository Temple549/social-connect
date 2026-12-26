import { Queue, QueueOptions, Worker, WorkerOptions, Job } from 'bullmq';
import { getRedisConnectionConfig } from '../config/redis';
import { log } from '../config/logger';

export type JobProcessor<T = any, R = any> = (job: Job<T>) => Promise<R>;

/**
 * Default queue options with sensible defaults
 */
const DEFAULT_QUEUE_OPTIONS: Partial<QueueOptions> = {
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000, // Start with 5 seconds
    },
    removeOnComplete: {
      age: 86400, // Keep completed jobs for 24 hours
      count: 1000, // Keep last 1000 completed jobs
    },
    removeOnFail: {
      age: 604800, // Keep failed jobs for 7 days
      count: 5000, // Keep last 5000 failed jobs
    },
  },
};

/**
 * Default worker options
 */
const DEFAULT_WORKER_OPTIONS: Partial<WorkerOptions> = {
  concurrency: 5, // Process 5 jobs concurrently
  limiter: {
    max: 10, // Max 10 jobs per duration
    duration: 1000, // Per second
  },
};

/**
 * Registry of all active queues
 */
const queueRegistry = new Map<string, Queue>();

/**
 * Registry of all active workers
 */
const workerRegistry = new Map<string, Worker>();

/**
 * Create or get a queue instance
 */
export function createQueue<T = any>(
  name: string,
  options: Partial<QueueOptions> = {}
): Queue<T> {
  const existingQueue = queueRegistry.get(name);
  if (existingQueue) {
    return existingQueue as Queue<T>;
  }

  const connection = getRedisConnectionConfig();
  const queue = new Queue<T>(name, {
    ...DEFAULT_QUEUE_OPTIONS,
    ...options,
    connection,
  });

  // Add error handler
  queue.on('error', (error) => {
    log.error('Queue error', {
      queue: name,
      error: error.message,
    });
  });

  queueRegistry.set(name, queue);
  log.info('Queue created', { queue: name });

  return queue;
}

/**
 * Create a worker for processing jobs in a queue
 */
export function createWorker<T = any, R = any>(
  queueName: string,
  processor: JobProcessor<T, R>,
  options: Partial<WorkerOptions> = {}
): Worker<T, R> {
  const existingWorker = workerRegistry.get(queueName);
  if (existingWorker) {
    return existingWorker as Worker<T, R>;
  }

  const connection = getRedisConnectionConfig();
  const worker = new Worker<T, R>(
    queueName,
    async (job) => {
      log.debug('Processing job', {
        queue: queueName,
        jobId: job.id,
        jobName: job.name,
        attempt: job.attemptsMade + 1,
      });

      try {
        const result = await processor(job);

        log.info('Job completed', {
          queue: queueName,
          jobId: job.id,
          jobName: job.name,
          attempt: job.attemptsMade + 1,
        });

        return result;
      } catch (error) {
        log.error('Job failed', {
          queue: queueName,
          jobId: job.id,
          jobName: job.name,
          attempt: job.attemptsMade + 1,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        throw error;
      }
    },
    {
      ...DEFAULT_WORKER_OPTIONS,
      ...options,
      connection,
    }
  );

  // Worker event handlers
  worker.on('completed', (job) => {
    log.info('Worker completed job', {
      queue: queueName,
      jobId: job.id,
      returnValue: job.returnvalue,
    });
  });

  worker.on('failed', (job, error) => {
    log.error('Worker job failed', {
      queue: queueName,
      jobId: job?.id,
      error: error.message,
      attempts: job?.attemptsMade,
    });
  });

  worker.on('error', (error) => {
    log.error('Worker error', {
      queue: queueName,
      error: error.message,
    });
  });

  worker.on('stalled', (jobId) => {
    log.warn('Job stalled', {
      queue: queueName,
      jobId,
    });
  });

  workerRegistry.set(queueName, worker);
  log.info('Worker created', { queue: queueName });

  return worker;
}

/**
 * Get a queue by name
 */
export function getQueue<T = any>(name: string): Queue<T> | undefined {
  return queueRegistry.get(name) as Queue<T> | undefined;
}

/**
 * Get a worker by queue name
 */
export function getWorker<T = any, R = any>(queueName: string): Worker<T, R> | undefined {
  return workerRegistry.get(queueName) as Worker<T, R> | undefined;
}

/**
 * Get all registered queue names
 */
export function getAllQueueNames(): string[] {
  return Array.from(queueRegistry.keys());
}

/**
 * Close a specific queue and its worker
 */
export async function closeQueue(name: string): Promise<void> {
  const queue = queueRegistry.get(name);
  const worker = workerRegistry.get(name);

  if (worker) {
    await worker.close();
    workerRegistry.delete(name);
    log.info('Worker closed', { queue: name });
  }

  if (queue) {
    await queue.close();
    queueRegistry.delete(name);
    log.info('Queue closed', { queue: name });
  }
}

/**
 * Close all queues and workers gracefully
 */
export async function closeAllQueues(): Promise<void> {
  log.info('Closing all queues and workers');

  // Close all workers first
  const workerPromises = Array.from(workerRegistry.entries()).map(
    async ([name, worker]) => {
      try {
        await worker.close();
        log.info('Worker closed', { queue: name });
      } catch (error) {
        log.error('Error closing worker', {
          queue: name,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
  );

  await Promise.all(workerPromises);
  workerRegistry.clear();

  // Then close all queues
  const queuePromises = Array.from(queueRegistry.entries()).map(
    async ([name, queue]) => {
      try {
        await queue.close();
        log.info('Queue closed', { queue: name });
      } catch (error) {
        log.error('Error closing queue', {
          queue: name,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
  );

  await Promise.all(queuePromises);
  queueRegistry.clear();

  log.info('All queues and workers closed');
}

/**
 * Health check for all queues
 */
export async function healthCheck(): Promise<{
  healthy: boolean;
  queues: Array<{
    name: string;
    status: 'active' | 'paused' | 'error';
    jobCounts?: {
      waiting: number;
      active: number;
      completed: number;
      failed: number;
      delayed: number;
    };
  }>;
}> {
  const queues = Array.from(queueRegistry.entries());
  const results = await Promise.all(
    queues.map(async ([name, queue]) => {
      try {
        const jobCounts = await queue.getJobCounts();
        const isPaused = await queue.isPaused();

        return {
          name,
          status: (isPaused ? 'paused' : 'active') as 'active' | 'paused',
          jobCounts: {
            waiting: jobCounts.waiting || 0,
            active: jobCounts.active || 0,
            completed: jobCounts.completed || 0,
            failed: jobCounts.failed || 0,
            delayed: jobCounts.delayed || 0,
          },
        };
      } catch (error) {
        log.error('Queue health check failed', {
          queue: name,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
        return {
          name,
          status: 'error' as const,
        };
      }
    })
  );

  const healthy = results.every((result) => result.status !== 'error');

  return {
    healthy,
    queues: results,
  };
}
