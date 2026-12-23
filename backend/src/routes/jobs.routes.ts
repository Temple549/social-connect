import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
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

router.get('/health', authMiddleware, requireOperator, getJobsHealth);

router.get('/metrics', authMiddleware, requireOperator, getJobsMetrics);

router.get('/queues', authMiddleware, requireOperator, getAllQueuesMetrics);

router.get(
  '/queues/:queueName',
  authMiddleware,
  requireOperator,
  validateRequest(endpoints.getQueueMetrics),
  getQueueMetricsHandler
);

router.get(
  '/queues/:queueName/jobs',
  authMiddleware,
  requireWorkspace,
  validateRequest(endpoints.listQueueJobs),
  getQueueJobs
);

router.get(
  '/queues/:queueName/jobs/:jobId',
  authMiddleware,
  requireWorkspace,
  validateRequest(endpoints.getQueueJob),
  getJobDetailsHandler
);

router.get('/workspace', authMiddleware, requireWorkspace, getWorkspaceJobs);

router.get('/workspace/rate-limits', authMiddleware, requireWorkspace, getWorkspaceRateLimits);

router.get('/dead-letter', authMiddleware, requireWorkspace, getDeadLetterStats_Handler);

router.get(
  '/dead-letter/jobs',
  authMiddleware,
  requireWorkspace,
  validateRequest(endpoints.listDeadLetterJobs),
  getDeadLetterJobsHandler
);

router.post(
  '/dead-letter/:jobId/retry',
  authMiddleware,
  requireWorkspace,
  validateRequest(endpoints.retryDeadLetterJob),
  retryDeadLetterJobHandler
);

export default router;
