import { Request, Response } from 'express';
import {
  getSystemMetrics,
  getAllQueueMetrics,
  getQueueMetrics,
  getRecentJobs,
  getJobDetails,
  getWorkspaceJobMetrics,
} from '../queues/job-metrics.service';
import {
  getDeadLetterStats,
  getDeadLetterJobs,
  retryDeadLetterJob,
} from '../queues/dead-letter.queue';
import { healthCheck } from '../queues/queue-factory';
import { getWorkspaceRateLimitStatus } from '../queues/workspace-rate-limiter';
import { log } from '../config/logger';

/**
 * GET /api/v1/jobs/health
 * Health check for all job queues
 */
export async function getJobsHealth(req: Request, res: Response): Promise<void> {
  try {
    const health = await healthCheck();

    res.status(health.healthy ? 200 : 503).json({
      success: health.healthy,
      data: health,
    });
  } catch (error) {
    log.error('Failed to get jobs health', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve job queue health',
    });
  }
}

/**
 * GET /api/v1/jobs/metrics
 * Get system-wide job metrics
 */
export async function getJobsMetrics(req: Request, res: Response): Promise<void> {
  try {
    const metrics = await getSystemMetrics();

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    log.error('Failed to get jobs metrics', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve job metrics',
    });
  }
}

/**
 * GET /api/v1/jobs/queues
 * Get metrics for all queues
 */
export async function getAllQueuesMetrics(req: Request, res: Response): Promise<void> {
  try {
    const metrics = await getAllQueueMetrics();

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    log.error('Failed to get all queues metrics', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve queue metrics',
    });
  }
}

/**
 * GET /api/v1/jobs/queues/:queueName
 * Get metrics for a specific queue
 */
export async function getQueueMetricsHandler(req: Request, res: Response): Promise<void> {
  try {
    const { queueName } = req.params;
    
    if (Array.isArray(queueName)) {
      res.status(400).json({
        success: false,
        error: 'Invalid queue name parameter',
      });
      return undefined;
    }
    
    const metrics = await getQueueMetrics(queueName);

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    log.error('Failed to get queue metrics', {
      queueName: req.params.queueName,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve queue metrics',
    });
  }
}

/**
 * GET /api/v1/jobs/queues/:queueName/jobs
 * Get the current workspace's recent jobs from a queue
 */
export async function getQueueJobs(req: Request, res: Response): Promise<void> {
  try {
    const { queueName } = req.params;
    const status = (req.query.status as string) || 'active';
    const limit = parseInt(req.query.limit as string) || 50;

    if (Array.isArray(queueName)) {
      res.status(400).json({
        success: false,
        error: 'Invalid queue name parameter',
      });
      return undefined;
    }

    if (!['waiting', 'active', 'completed', 'failed', 'delayed'].includes(status)) {
      res.status(400).json({
        success: false,
        error: 'Invalid status. Must be one of: waiting, active, completed, failed, delayed',
      });
      return undefined;
    }

    const jobs = await getRecentJobs(
      queueName,
      status as 'waiting' | 'active' | 'completed' | 'failed' | 'delayed',
      req.workspaceId!,
      Math.min(limit, 100) // Cap at 100
    );

    res.json({
      success: true,
      data: jobs,
    });
  } catch (error) {
    log.error('Failed to get queue jobs', {
      queueName: req.params.queueName,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve queue jobs',
    });
  }
}

/**
 * GET /api/v1/jobs/queues/:queueName/jobs/:jobId
 * Get details for a specific job
 */
export async function getJobDetailsHandler(req: Request, res: Response): Promise<void> {
  try {
    const { queueName, jobId } = req.params;
    
    if (Array.isArray(queueName) || Array.isArray(jobId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid parameter',
      });
      return undefined;
    }
    
    const job = await getJobDetails(queueName, jobId, req.workspaceId!);

    if (!job) {
      res.status(404).json({
        success: false,
        error: 'Job not found',
      });
      return undefined;
    }

    res.json({
      success: true,
      data: job,
    });
  } catch (error) {
    log.error('Failed to get job details', {
      queueName: req.params.queueName,
      jobId: req.params.jobId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve job details',
    });
  }
}

/**
 * GET /api/v1/jobs/workspace
 * Get job metrics for the current workspace
 */
export async function getWorkspaceJobs(req: Request, res: Response): Promise<void> {
  try {
    const workspaceId = (req as any).workspaceId;

    if (!workspaceId) {
      res.status(401).json({
        success: false,
        error: 'Workspace context required',
      });
      return undefined;
    }

    const metrics = await getWorkspaceJobMetrics(workspaceId);

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    log.error('Failed to get workspace jobs', {
      workspaceId: (req as any).workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve workspace job metrics',
    });
  }
}

/**
 * GET /api/v1/jobs/dead-letter
 * Get dead letter queue statistics for the current workspace
 */
export async function getDeadLetterStats_Handler(req: Request, res: Response): Promise<void> {
  try {
    const stats = await getDeadLetterStats(req.workspaceId!);

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    log.error('Failed to get dead letter stats', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve dead letter queue statistics',
    });
  }
}

/**
 * GET /api/v1/jobs/dead-letter/jobs
 * Get the current workspace's jobs in the dead letter queue
 */
export async function getDeadLetterJobsHandler(req: Request, res: Response): Promise<void> {
  try {
    const start = parseInt(req.query.start as string) || 0;
    const end = parseInt(req.query.end as string) || 99;

    const jobs = await getDeadLetterJobs({ workspaceId: req.workspaceId!, start, end });

    res.json({
      success: true,
      data: jobs.map((job) => ({
        id: job.id,
        originalQueue: job.data.originalQueue,
        originalJobId: job.data.originalJobId,
        originalJobName: job.data.originalJobName,
        failureReason: job.data.failureReason,
        failedAt: job.data.failedAt,
        attemptsMade: job.data.attemptsMade,
      })),
    });
  } catch (error) {
    log.error('Failed to get dead letter jobs', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve dead letter queue jobs',
    });
  }
}

/**
 * POST /api/v1/jobs/dead-letter/:jobId/retry
 * Retry a job from the dead letter queue
 */
export async function retryDeadLetterJobHandler(req: Request, res: Response): Promise<void> {
  try {
    const { jobId } = req.params;
    
    if (Array.isArray(jobId)) {
      res.status(400).json({
        success: false,
        error: 'Invalid job ID parameter',
      });
      return undefined;
    }
    
    const result = await retryDeadLetterJob(jobId, req.workspaceId!);

    if (!result.success) {
      res.status(400).json({
        success: false,
        error: result.error || 'Failed to retry job',
      });
      return undefined;
    }

    res.json({
      success: true,
      data: {
        newJobId: result.newJobId,
        message: 'Job successfully moved back to original queue',
      },
    });
  } catch (error) {
    log.error('Failed to retry dead letter job', {
      jobId: req.params.jobId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retry job',
    });
  }
}

/**
 * GET /api/v1/jobs/workspace/rate-limits
 * Get rate limit status for the current workspace
 */
export async function getWorkspaceRateLimits(req: Request, res: Response): Promise<void> {
  try {
    const workspaceId = (req as any).workspaceId;

    if (!workspaceId) {
      res.status(401).json({
        success: false,
        error: 'Workspace context required',
      });
      return undefined;
    }

    const rateLimits = await getWorkspaceRateLimitStatus(workspaceId);

    res.json({
      success: true,
      data: rateLimits,
    });
  } catch (error) {
    log.error('Failed to get workspace rate limits', {
      workspaceId: (req as any).workspaceId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve rate limit status',
    });
  }
}
