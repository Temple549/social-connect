import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { AppError, NotFoundError } from '../errors';
import { queryOf } from '../middleware/validation.middleware';
import { getDeadLetterJobs, getDeadLetterStats, retryDeadLetterJob } from '../queues/dead-letter.queue';
import {
  getAllQueueMetrics,
  getJobDetails,
  getQueueMetrics,
  getRecentJobs,
  getSystemMetrics,
  getWorkspaceJobMetrics,
  JobDetails,
} from '../queues/job-metrics.service';
import { healthCheck } from '../queues/queue-factory';
import { getWorkspaceRateLimitStatus } from '../queues/workspace-rate-limiter';
import { pageOfArray } from '../utils/pagination';
import { respond } from '../utils/respond';

function toJob(job: JobDetails) {
  return {
    ...job,
    timestamp: job.timestamp.toISOString(),
    processedOn: job.processedOn?.toISOString() ?? null,
    finishedOn: job.finishedOn?.toISOString() ?? null,
    failedReason: job.failedReason ?? null,
    delay: job.delay ?? null,
  };
}

// Job data is stored as JSON, so dates come back from Redis as strings.
const toIsoDate = (value: Date | string) => new Date(value).toISOString();

export async function getJobsHealth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const health = await healthCheck();
    if (!health.healthy) {
      throw new AppError('Job queues are unhealthy.', 'SERVICE_UNAVAILABLE', 503);
    }
    respond(res, endpoints.getJobsHealth, {
      data: {
        healthy: health.healthy,
        queues: health.queues.map((queue) => ({ ...queue, jobCounts: queue.jobCounts ?? null })),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getJobsMetrics(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    respond(res, endpoints.getJobsMetrics, { data: await getSystemMetrics() });
  } catch (error) {
    next(error);
  }
}

export async function getAllQueuesMetrics(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    respond(res, endpoints.listQueueMetrics, { data: await getAllQueueMetrics() });
  } catch (error) {
    next(error);
  }
}

export async function getQueueMetricsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    respond(res, endpoints.getQueueMetrics, {
      data: await getQueueMetrics(req.params.queueName as string),
    });
  } catch (error) {
    next(error);
  }
}

export async function getQueueJobs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { status, ...page } = queryOf(req, endpoints.listQueueJobs);
    const { items, pagination } = await getRecentJobs(
      req.params.queueName as string,
      status,
      req.workspaceId!,
      page
    );
    respond(res, endpoints.listQueueJobs, { data: items.map(toJob), pagination });
  } catch (error) {
    next(error);
  }
}

export async function getJobDetailsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const job = await getJobDetails(
      req.params.queueName as string,
      req.params.jobId as string,
      req.workspaceId!
    );
    if (!job) {
      throw new NotFoundError('Job not found.', 'Job');
    }
    respond(res, endpoints.getQueueJob, { data: toJob(job) });
  } catch (error) {
    next(error);
  }
}

export async function getWorkspaceJobs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    respond(res, endpoints.getWorkspaceJobs, { data: await getWorkspaceJobMetrics(req.workspaceId!) });
  } catch (error) {
    next(error);
  }
}

export async function getDeadLetterStats_Handler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const stats = await getDeadLetterStats(req.workspaceId!);
    respond(res, endpoints.getDeadLetterStats, {
      data: {
        ...stats,
        recent: stats.recent.map((job) => ({ ...job, failedAt: toIsoDate(job.failedAt) })),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDeadLetterJobsHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const jobs = await getDeadLetterJobs({ workspaceId: req.workspaceId! });
    const { items, pagination } = pageOfArray(jobs, queryOf(req, endpoints.listDeadLetterJobs));
    respond(res, endpoints.listDeadLetterJobs, {
      data: items.map((job) => ({
        id: job.id!,
        originalQueue: job.data.originalQueue,
        originalJobId: job.data.originalJobId,
        originalJobName: job.data.originalJobName,
        failureReason: job.data.failureReason,
        failedAt: toIsoDate(job.data.failedAt),
        attemptsMade: job.data.attemptsMade,
      })),
      pagination,
    });
  } catch (error) {
    next(error);
  }
}

export async function retryDeadLetterJobHandler(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await retryDeadLetterJob(req.params.jobId as string, req.workspaceId!);
    if (!result.success || !result.newJobId) {
      throw new NotFoundError(result.error ?? 'Dead letter job not found', 'Job');
    }
    respond(res, endpoints.retryDeadLetterJob, {
      data: { message: 'Job successfully moved back to original queue', newJobId: result.newJobId },
    });
  } catch (error) {
    next(error);
  }
}

export async function getWorkspaceRateLimits(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const limits = await getWorkspaceRateLimitStatus(req.workspaceId!);
    respond(res, endpoints.getWorkspaceRateLimits, {
      data: Object.fromEntries(
        Object.entries(limits).map(([queue, limit]) => [
          queue,
          { ...limit, resetAt: limit.resetAt.toISOString() },
        ])
      ),
    });
  } catch (error) {
    next(error);
  }
}
