import { getRedisClient, closeRedisConnection } from '../config/redis';
import { closeAllQueues, getAllQueueNames } from './queue-factory';
import { initScheduledPublishingWorker } from './scheduled-publishing.queue';
import { initAnalyticsSyncWorker } from './analytics-sync.queue';
import { initCommentSyncWorker } from './comment-sync.queue';
import { 
  initDeadLetterWorker, 
  setupDeadLetterQueueListeners,
  closeDeadLetterQueueListeners 
} from './dead-letter.queue';
import { log } from '../config/logger';

/**
 * Initialize all queue workers
 * This starts background job processing for:
 * - Scheduled content publishing
 * - Analytics sync (insights and ad campaigns)
 * - Comment sync
 * - Dead letter queue (failed jobs)
 */
export async function initializeWorkers(): Promise<void> {
  try {
    // Connect to Redis first
    await getRedisClient();
    log.info('Redis connection established for job queues');

    // Initialize all workers
    initScheduledPublishingWorker();
    initAnalyticsSyncWorker();
    initCommentSyncWorker();
    initDeadLetterWorker();

    // Setup dead letter queue event listeners for all queues
    await setupDeadLetterQueueListeners(getAllQueueNames());

    log.info('All job queue workers initialized successfully', {
      queues: ['scheduled-publishing', 'analytics-sync', 'comment-sync', 'dead-letter'],
    });
  } catch (error) {
    log.error('Failed to initialize workers', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Gracefully shutdown all workers and close connections
 */
export async function shutdownWorkers(): Promise<void> {
  try {
    log.info('Shutting down job queue workers...');

    // Close dead letter queue event listeners first
    await closeDeadLetterQueueListeners();

    // Close all queues and workers
    await closeAllQueues();

    // Close Redis connection
    await closeRedisConnection();

    log.info('All workers and connections closed successfully');
  } catch (error) {
    log.error('Error during worker shutdown', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}
