import { Queue, Job } from 'bullmq';
import { Types } from 'mongoose';
import { createQueue, createWorker } from './queue-factory';
import { QUEUE_NAMES, JOB_NAMES } from './queue-names';
import { publishScheduledContent } from '../services/publication-orchestrator.service';
import { PublicationService } from '../services/PublicationService';
import { Content } from '../models/Content';
import { log } from '../config/logger';
import {
  enforceWorkspaceRateLimit,
  recordJobCreation,
} from './workspace-rate-limiter';

/**
 * Job data for publishing scheduled content
 */
export interface PublishContentJobData {
  contentId: string;
  workspaceId: string;
  scheduledFor: Date;
}

/**
 * Job data for retrying failed publications
 */
export interface RetryPublicationJobData {
  publicationId: string;
  workspaceId: string;
  contentId: string;
  platform: 'facebook' | 'instagram';
  socialAccountId: string;
  attempt: number;
}

let scheduledPublishingQueue: Queue<PublishContentJobData | RetryPublicationJobData>;

/**
 * Initialize the scheduled publishing queue
 */
export function initScheduledPublishingQueue(): Queue<
  PublishContentJobData | RetryPublicationJobData
> {
  if (scheduledPublishingQueue) {
    return scheduledPublishingQueue;
  }

  scheduledPublishingQueue = createQueue<PublishContentJobData | RetryPublicationJobData>(
    QUEUE_NAMES.SCHEDULED_PUBLISHING,
    {
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 60000, // Start with 1 minute for publishing retries
        },
        removeOnComplete: {
          age: 86400 * 7, // Keep completed publishing jobs for 7 days
          count: 10000,
        },
        removeOnFail: false, // Keep all failed jobs for manual review
      },
    }
  );

  return scheduledPublishingQueue;
}

/**
 * Process scheduled publishing jobs
 */
async function processPublishContent(job: Job<PublishContentJobData>): Promise<void> {
  const { contentId, workspaceId } = job.data;

  log.info('Processing scheduled content publication', {
    jobId: job.id,
    contentId,
    workspaceId,
  });

  try {
    const content = await Content.findOne({
      _id: new Types.ObjectId(contentId),
      workspace: new Types.ObjectId(workspaceId),
      status: 'scheduled',
    });

    if (!content) {
      log.warn('Scheduled content not found or already published', {
        jobId: job.id,
        contentId,
        workspaceId,
      });
      return;
    }

    // Execute publishing through existing orchestrator
    const results = await publishScheduledContent({
      _id: content._id as Types.ObjectId,
      workspace: content.workspace as Types.ObjectId,
    });

    // Check if any publications failed and need retry
    for (const result of results) {
      if (result.status === 'failed' && result.publicationId) {
        // Get the publication to check if it's retryable
        const { Publication } = await import('../models/Publication.js');
        const publication = await Publication.findOne({
          _id: new Types.ObjectId(result.publicationId),
          workspace: new Types.ObjectId(workspaceId),
        }).lean();

        if (publication && publication.nextAttemptAt) {
          // Schedule retry job
          await schedulePublicationRetry({
            publicationId: result.publicationId,
            workspaceId,
            contentId,
            platform: result.platform,
            socialAccountId: (publication.socialAccount as Types.ObjectId).toString(),
            retryAt: publication.nextAttemptAt,
            attempt: (publication.attempts || 1) + 1,
          });
        }
      }
    }

    log.info('Scheduled content publication completed', {
      jobId: job.id,
      contentId,
      results: results.map((r) => ({ platform: r.platform, status: r.status })),
    });
  } catch (error) {
    log.error('Failed to process scheduled content', {
      jobId: job.id,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Process publication retry jobs
 */
async function processRetryPublication(job: Job<RetryPublicationJobData>): Promise<void> {
  const { publicationId, workspaceId, contentId, platform, socialAccountId, attempt } = job.data;

  log.info('Retrying publication', {
    jobId: job.id,
    publicationId,
    platform,
    attempt,
  });

  try {
    // Re-execute the publication
    const { publishContentToPlatforms } = await import(
      '../services/publication-orchestrator.service.js'
    );

    const results = await publishContentToPlatforms({
      workspaceId: new Types.ObjectId(workspaceId),
      contentId: new Types.ObjectId(contentId),
      targets: [
        {
          platform,
          socialAccountId: new Types.ObjectId(socialAccountId),
        },
      ],
    });

    const result = results[0];
    if (result.status === 'failed') {
      log.error('Publication retry failed', {
        jobId: job.id,
        publicationId,
        platform,
        attempt,
        error: result.error,
      });
      throw new Error(result.error?.message || 'Publication failed');
    }

    log.info('Publication retry succeeded', {
      jobId: job.id,
      publicationId,
      platform,
      attempt,
    });
  } catch (error) {
    log.error('Failed to retry publication', {
      jobId: job.id,
      publicationId,
      platform,
      attempt,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Initialize the scheduled publishing worker
 */
export function initScheduledPublishingWorker(): void {
  createWorker<PublishContentJobData | RetryPublicationJobData>(
    QUEUE_NAMES.SCHEDULED_PUBLISHING,
    async (job) => {
      if (job.name === JOB_NAMES.PUBLISH_CONTENT) {
        await processPublishContent(job as Job<PublishContentJobData>);
      } else if (job.name === JOB_NAMES.RETRY_PUBLICATION) {
        await processRetryPublication(job as Job<RetryPublicationJobData>);
      } else {
        log.warn('Unknown job name in scheduled publishing queue', {
          jobName: job.name,
          jobId: job.id,
        });
      }
    },
    {
      concurrency: 3, // Process 3 publishing jobs concurrently
      limiter: {
        max: 20, // Max 20 publishing jobs per minute (avoid provider rate limits)
        duration: 60000,
      },
    }
  );

  log.info('Scheduled publishing worker initialized');
}

/**
 * Schedule a content publication job
 */
export async function scheduleContentPublication(data: {
  contentId: string;
  workspaceId: string;
  scheduledFor: Date;
}): Promise<string> {
  // Enforce rate limit
  await enforceWorkspaceRateLimit(data.workspaceId, QUEUE_NAMES.SCHEDULED_PUBLISHING);

  const queue = initScheduledPublishingQueue();

  const delay = data.scheduledFor.getTime() - Date.now();

  const job = await queue.add(
    JOB_NAMES.PUBLISH_CONTENT,
    {
      contentId: data.contentId,
      workspaceId: data.workspaceId,
      scheduledFor: data.scheduledFor,
    },
    {
      delay: Math.max(0, delay), // Don't allow negative delays
      jobId: `publish-${data.workspaceId}-${data.contentId}`, // Prevent duplicates
    }
  );

  // Record job creation for rate limiting
  await recordJobCreation(data.workspaceId, QUEUE_NAMES.SCHEDULED_PUBLISHING, job.id!);

  log.info('Scheduled content publication job', {
    jobId: job.id,
    contentId: data.contentId,
    workspaceId: data.workspaceId,
    scheduledFor: data.scheduledFor,
    delayMs: delay,
  });

  return job.id!;
}

/**
 * Schedule a publication retry job
 */
export async function schedulePublicationRetry(data: {
  publicationId: string;
  workspaceId: string;
  contentId: string;
  platform: 'facebook' | 'instagram';
  socialAccountId: string;
  retryAt: Date;
  attempt: number;
}): Promise<string> {
  const queue = initScheduledPublishingQueue();

  const delay = data.retryAt.getTime() - Date.now();

  const job = await queue.add(
    JOB_NAMES.RETRY_PUBLICATION,
    {
      publicationId: data.publicationId,
      workspaceId: data.workspaceId,
      contentId: data.contentId,
      platform: data.platform,
      socialAccountId: data.socialAccountId,
      attempt: data.attempt,
    },
    {
      delay: Math.max(0, delay),
      jobId: `retry-${data.publicationId}-${data.attempt}`, // Unique per attempt
    }
  );

  log.info('Scheduled publication retry job', {
    jobId: job.id,
    publicationId: data.publicationId,
    platform: data.platform,
    attempt: data.attempt,
    retryAt: data.retryAt,
    delayMs: delay,
  });

  return job.id!;
}

/**
 * Cancel a scheduled publication job
 */
export async function cancelScheduledPublication(
  workspaceId: string,
  contentId: string
): Promise<boolean> {
  const queue = initScheduledPublishingQueue();
  const jobId = `publish-${workspaceId}-${contentId}`;

  try {
    const job = await queue.getJob(jobId);
    if (job) {
      await job.remove();
      log.info('Cancelled scheduled publication', {
        jobId,
        contentId,
        workspaceId,
      });
      return true;
    }
    return false;
  } catch (error) {
    log.error('Failed to cancel scheduled publication', {
      jobId,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return false;
  }
}

/**
 * Get scheduled publishing queue
 */
export function getScheduledPublishingQueue(): Queue<
  PublishContentJobData | RetryPublicationJobData
> {
  return scheduledPublishingQueue || initScheduledPublishingQueue();
}
