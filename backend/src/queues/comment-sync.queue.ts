import { Queue, Job } from 'bullmq';
import { Types } from 'mongoose';
import { createQueue, createWorker } from './queue-factory';
import { QUEUE_NAMES, JOB_NAMES } from './queue-names';
import { syncFacebookComments, syncInstagramComments } from '../services/comment.service';
import { Content } from '../models/Content';
import { Publication } from '../models/Publication';
import { log } from '../config/logger';

/**
 * Job data for syncing Facebook comments
 */
export interface SyncFacebookCommentsJobData {
  contentId: string;
  workspaceId: string;
  publicationId?: string;
}

/**
 * Job data for syncing Instagram comments
 */
export interface SyncInstagramCommentsJobData {
  contentId: string;
  workspaceId: string;
  publicationId?: string;
}

type CommentSyncJobData = SyncFacebookCommentsJobData | SyncInstagramCommentsJobData;

let commentSyncQueue: Queue<CommentSyncJobData>;

/**
 * Initialize the comment sync queue
 */
export function initCommentSyncQueue(): Queue<CommentSyncJobData> {
  if (commentSyncQueue) {
    return commentSyncQueue;
  }

  commentSyncQueue = createQueue<CommentSyncJobData>(QUEUE_NAMES.COMMENT_SYNC, {
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 30000, // Start with 30 seconds for comment sync
      },
      removeOnComplete: {
        age: 86400 * 2, // Keep completed comment sync jobs for 2 days
        count: 5000,
      },
      removeOnFail: {
        age: 86400 * 7, // Keep failed comment sync jobs for 7 days
        count: 1000,
      },
    },
  });

  return commentSyncQueue;
}

/**
 * Process Facebook comments sync
 */
async function processFacebookComments(job: Job<SyncFacebookCommentsJobData>): Promise<void> {
  const { contentId, workspaceId } = job.data;

  log.info('Syncing Facebook comments', {
    jobId: job.id,
    contentId,
    workspaceId,
  });

  try {
    const comments = await syncFacebookComments(
      new Types.ObjectId(contentId),
      new Types.ObjectId(workspaceId)
    );

    log.info('Facebook comments synced', {
      jobId: job.id,
      contentId,
      workspaceId,
      commentsCount: comments.length,
    });
  } catch (error) {
    log.error('Failed to sync Facebook comments', {
      jobId: job.id,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Process Instagram comments sync
 */
async function processInstagramComments(job: Job<SyncInstagramCommentsJobData>): Promise<void> {
  const { contentId, workspaceId } = job.data;

  log.info('Syncing Instagram comments', {
    jobId: job.id,
    contentId,
    workspaceId,
  });

  try {
    const comments = await syncInstagramComments(
      new Types.ObjectId(contentId),
      new Types.ObjectId(workspaceId)
    );

    log.info('Instagram comments synced', {
      jobId: job.id,
      contentId,
      workspaceId,
      commentsCount: comments.length,
    });
  } catch (error) {
    log.error('Failed to sync Instagram comments', {
      jobId: job.id,
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Initialize the comment sync worker
 */
export function initCommentSyncWorker(): void {
  createWorker<CommentSyncJobData>(
    QUEUE_NAMES.COMMENT_SYNC,
    async (job) => {
      if (job.name === JOB_NAMES.SYNC_FACEBOOK_COMMENTS) {
        await processFacebookComments(job as Job<SyncFacebookCommentsJobData>);
      } else if (job.name === JOB_NAMES.SYNC_INSTAGRAM_COMMENTS) {
        await processInstagramComments(job as Job<SyncInstagramCommentsJobData>);
      } else {
        log.warn('Unknown job name in comment sync queue', {
          jobName: job.name,
          jobId: job.id,
        });
      }
    },
    {
      concurrency: 5, // Process 5 comment sync jobs concurrently
      limiter: {
        max: 30, // Max 30 comment sync requests per minute (avoid Meta rate limits)
        duration: 60000,
      },
    }
  );

  log.info('Comment sync worker initialized');
}

/**
 * Schedule Facebook comments sync
 */
export async function scheduleFacebookCommentsSync(data: {
  contentId: string;
  workspaceId: string;
  delay?: number;
}): Promise<string> {
  const queue = initCommentSyncQueue();

  const job = await queue.add(
    JOB_NAMES.SYNC_FACEBOOK_COMMENTS,
    {
      contentId: data.contentId,
      workspaceId: data.workspaceId,
    },
    {
      delay: data.delay || 0,
      jobId: `fb-comments-${data.workspaceId}-${data.contentId}-${Date.now()}`,
    }
  );

  log.info('Scheduled Facebook comments sync', {
    jobId: job.id,
    contentId: data.contentId,
    workspaceId: data.workspaceId,
  });

  return job.id!;
}

/**
 * Schedule Instagram comments sync
 */
export async function scheduleInstagramCommentsSync(data: {
  contentId: string;
  workspaceId: string;
  delay?: number;
}): Promise<string> {
  const queue = initCommentSyncQueue();

  const job = await queue.add(
    JOB_NAMES.SYNC_INSTAGRAM_COMMENTS,
    {
      contentId: data.contentId,
      workspaceId: data.workspaceId,
    },
    {
      delay: data.delay || 0,
      jobId: `ig-comments-${data.workspaceId}-${data.contentId}-${Date.now()}`,
    }
  );

  log.info('Scheduled Instagram comments sync', {
    jobId: job.id,
    contentId: data.contentId,
    workspaceId: data.workspaceId,
  });

  return job.id!;
}

/**
 * Schedule recurring comment sync for published content
 * Syncs comments every 15 minutes for active content
 */
export async function scheduleRecurringCommentSync(
  workspaceId: string,
  contentIds: string[]
): Promise<void> {
  const queue = initCommentSyncQueue();

  for (const contentId of contentIds) {
    // Check which platforms this content is published on
    const publications = await Publication.find({
      content: new Types.ObjectId(contentId),
      workspace: new Types.ObjectId(workspaceId),
      status: 'published',
    })
      .select('platform')
      .lean();

    for (const publication of publications) {
      if (publication.platform === 'facebook') {
        await queue.add(
          JOB_NAMES.SYNC_FACEBOOK_COMMENTS,
          {
            contentId,
            workspaceId,
          },
          {
            repeat: {
              pattern: '*/15 * * * *', // Every 15 minutes
            },
            jobId: `recurring-fb-comments-${workspaceId}-${contentId}`,
          }
        );
      } else if (publication.platform === 'instagram') {
        await queue.add(
          JOB_NAMES.SYNC_INSTAGRAM_COMMENTS,
          {
            contentId,
            workspaceId,
          },
          {
            repeat: {
              pattern: '*/15 * * * *', // Every 15 minutes
            },
            jobId: `recurring-ig-comments-${workspaceId}-${contentId}`,
          }
        );
      }
    }
  }

  log.info('Scheduled recurring comment sync', {
    workspaceId,
    contentCount: contentIds.length,
  });
}

/**
 * Schedule comment sync for newly published content
 * Initial sync after 5 minutes, then recurring every 15 minutes
 */
export async function scheduleCommentsForNewPublication(data: {
  contentId: string;
  workspaceId: string;
  platform: 'facebook' | 'instagram';
}): Promise<void> {
  const queue = initCommentSyncQueue();
  const { contentId, workspaceId, platform } = data;

  const jobName =
    platform === 'facebook'
      ? JOB_NAMES.SYNC_FACEBOOK_COMMENTS
      : JOB_NAMES.SYNC_INSTAGRAM_COMMENTS;

  // Schedule initial sync after 5 minutes (give time for comments to appear)
  await queue.add(
    jobName,
    {
      contentId,
      workspaceId,
    },
    {
      delay: 5 * 60 * 1000, // 5 minutes
      jobId: `initial-${platform}-comments-${workspaceId}-${contentId}`,
    }
  );

  // Schedule recurring sync every 15 minutes
  await queue.add(
    jobName,
    {
      contentId,
      workspaceId,
    },
    {
      repeat: {
        pattern: '*/15 * * * *', // Every 15 minutes
      },
      jobId: `recurring-${platform}-comments-${workspaceId}-${contentId}`,
    }
  );

  log.info('Scheduled comment sync for new publication', {
    contentId,
    workspaceId,
    platform,
  });
}

/**
 * Cancel recurring comment sync for content
 */
export async function cancelRecurringCommentSync(
  workspaceId: string,
  contentId: string
): Promise<void> {
  const queue = initCommentSyncQueue();

  // Cancel both Facebook and Instagram recurring jobs
  const fbJobId = `recurring-fb-comments-${workspaceId}-${contentId}`;
  const igJobId = `recurring-ig-comments-${workspaceId}-${contentId}`;

  try {
    const fbJob = await queue.getJob(fbJobId);
    if (fbJob) {
      await fbJob.remove();
      log.info('Cancelled recurring Facebook comment sync', {
        jobId: fbJobId,
        contentId,
        workspaceId,
      });
    }

    const igJob = await queue.getJob(igJobId);
    if (igJob) {
      await igJob.remove();
      log.info('Cancelled recurring Instagram comment sync', {
        jobId: igJobId,
        contentId,
        workspaceId,
      });
    }
  } catch (error) {
    log.error('Failed to cancel recurring comment sync', {
      contentId,
      workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}

/**
 * Get comment sync queue
 */
export function getCommentSyncQueue(): Queue<CommentSyncJobData> {
  return commentSyncQueue || initCommentSyncQueue();
}
