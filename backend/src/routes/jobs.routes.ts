import { Router } from 'express';
import { authenticate as authMiddleware } from '../middleware/auth.middleware';
import { requireOperator } from '../middleware/operator.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';
import {
  getJobsHealth,
  getJobsMetrics,
  getAllQueuesMetrics,
  getQueueMetricsHandler,
  getQueueJobs,
  getJobDetailsHandler,
  getWorkspaceJobs,
  getDeadLetterStats_Handler,
  getDeadLetterJobsHandler,
  retryDeadLetterJobHandler,
  getWorkspaceRateLimits,
} from '../controllers/jobs.controller';

const router = Router();

/**
 * @openapi
 * /jobs/health:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Health check for job queues
 *     description: Returns health status of all job queues. Operators only.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Job queues are healthy
 *       503:
 *         description: Job queues have issues
 */
router.get('/health', authMiddleware, requireOperator, getJobsHealth);

/**
 * @openapi
 * /jobs/metrics:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get system-wide job metrics
 *     description: Returns aggregated metrics across all queues. Operators only.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: System metrics retrieved successfully
 */
router.get('/metrics', authMiddleware, requireOperator, getJobsMetrics);

/**
 * @openapi
 * /jobs/queues:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get metrics for all queues
 *     description: Returns detailed metrics for each queue. Operators only.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Queue metrics retrieved successfully
 */
router.get('/queues', authMiddleware, requireOperator, getAllQueuesMetrics);

/**
 * @openapi
 * /jobs/queues/{queueName}:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get metrics for a specific queue
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: queueName
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Queue metrics retrieved successfully
 */
router.get('/queues/:queueName', authMiddleware, requireOperator, getQueueMetricsHandler);

/**
 * @openapi
 * /jobs/queues/{queueName}/jobs:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get recent jobs from a queue
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: queueName
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [waiting, active, completed, failed, delayed]
 *           default: active
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *           maximum: 100
 *     responses:
 *       200:
 *         description: Jobs retrieved successfully
 */
router.get('/queues/:queueName/jobs', authMiddleware, requireWorkspace, getQueueJobs);

/**
 * @openapi
 * /jobs/queues/{queueName}/jobs/{jobId}:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get details for a specific job
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: queueName
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Job details retrieved successfully
 *       404:
 *         description: Job not found
 */
router.get('/queues/:queueName/jobs/:jobId', authMiddleware, requireWorkspace, getJobDetailsHandler);

/**
 * @openapi
 * /jobs/workspace:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get job metrics for current workspace
 *     description: Returns job metrics filtered by workspace
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Workspace job metrics retrieved successfully
 */
router.get('/workspace', authMiddleware, requireWorkspace, getWorkspaceJobs);

/**
 * @openapi
 * /jobs/workspace/rate-limits:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get rate limit status for current workspace
 *     description: Returns rate limit usage and remaining quota for each queue
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Rate limit status retrieved successfully
 */
router.get('/workspace/rate-limits', authMiddleware, requireWorkspace, getWorkspaceRateLimits);

/**
 * @openapi
 * /jobs/dead-letter:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get dead letter queue statistics
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Dead letter queue statistics retrieved successfully
 */
router.get('/dead-letter', authMiddleware, requireWorkspace, getDeadLetterStats_Handler);

/**
 * @openapi
 * /jobs/dead-letter/jobs:
 *   get:
 *     tags:
 *       - Jobs
 *     summary: Get jobs in the dead letter queue
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: start
 *         schema:
 *           type: integer
 *           default: 0
 *       - in: query
 *         name: end
 *         schema:
 *           type: integer
 *           default: 99
 *     responses:
 *       200:
 *         description: Dead letter queue jobs retrieved successfully
 */
router.get('/dead-letter/jobs', authMiddleware, requireWorkspace, getDeadLetterJobsHandler);

/**
 * @openapi
 * /jobs/dead-letter/{jobId}/retry:
 *   post:
 *     tags:
 *       - Jobs
 *     summary: Retry a job from the dead letter queue
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Job successfully retried
 *       400:
 *         description: Failed to retry job
 */
router.post('/dead-letter/:jobId/retry', authMiddleware, requireWorkspace, retryDeadLetterJobHandler);

export default router;
