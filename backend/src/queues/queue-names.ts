/**
 * Centralized queue name constants
 */
export const QUEUE_NAMES = {
  SCHEDULED_PUBLISHING: 'scheduled-publishing',
  ANALYTICS_SYNC: 'analytics-sync',
  COMMENT_SYNC: 'comment-sync',
  DEAD_LETTER: 'dead-letter',
} as const;

/**
 * Job name constants for each queue
 */
export const JOB_NAMES = {
  // Scheduled publishing jobs
  PUBLISH_PUBLICATION: 'publish-publication',

  // Reads for published posts
  SYNC_INSIGHTS: 'sync-insights',
  SYNC_COMMENTS: 'sync-comments',

  // Dead letter queue
  FAILED_JOB: 'failed-job',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
