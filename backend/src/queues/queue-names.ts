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
  PUBLISH_CONTENT: 'publish-content',
  RETRY_PUBLICATION: 'retry-publication',

  // Analytics sync jobs
  SYNC_FACEBOOK_INSIGHTS: 'sync-facebook-insights',
  SYNC_INSTAGRAM_INSIGHTS: 'sync-instagram-insights',
  SYNC_AD_CAMPAIGN_METRICS: 'sync-ad-campaign-metrics',

  // Comment sync jobs
  SYNC_FACEBOOK_COMMENTS: 'sync-facebook-comments',
  SYNC_INSTAGRAM_COMMENTS: 'sync-instagram-comments',

  // Dead letter queue
  FAILED_JOB: 'failed-job',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];
