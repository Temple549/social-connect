import { Queue, Job } from 'bullmq';
import { getQueue, getAllQueueNames } from './queue-factory';
import { log } from '../config/logger';
import { NotFoundError } from '../errors';
import { Page, pageOfArray, PageRequest } from '../utils/pagination';
import { belongsToWorkspace, WORKSPACE_JOB_SCAN_LIMIT } from './workspace-jobs';

/**
 * Job status counts for a queue
 */
export interface QueueJobCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

/**
 * Queue metrics including processing rates and latency
 */
export interface QueueMetrics {
  name: string;
  jobCounts: QueueJobCounts;
  isPaused: boolean;
  
  // Performance metrics
  processingRate: number; // jobs per minute
  averageLatency: number; // ms
  failureRate: number; // percentage
  
  // Worker info
  workers: {
    active: number;
    total: number;
  };
}

/**
 * Overall system metrics across all queues
 */
export interface SystemMetrics {
  totalJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  queueCount: number;
  
  // Aggregated performance
  overallProcessingRate: number;
  overallFailureRate: number;
  
  // Resource health
  healthy: boolean;
  issues: string[];
}

/**
 * Job details for monitoring
 */
export interface JobDetails {
  id: string;
  name: string;
  queueName: string;
  status: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';
  data: any;
  progress: number;
  attemptsMade: number;
  maxAttempts: number;
  timestamp: Date;
  processedOn?: Date;
  finishedOn?: Date;
  failedReason?: string;
  delay?: number;
}

/**
 * Get job counts for a specific queue
 */
export async function getQueueJobCounts(queueName: string): Promise<QueueJobCounts> {
  const queue = getQueue(queueName);
  if (!queue) {
    throw new NotFoundError('Queue not found.', 'Queue');
  }

  const counts = await queue.getJobCounts();
  
  return {
    waiting: counts.waiting || 0,
    active: counts.active || 0,
    completed: counts.completed || 0,
    failed: counts.failed || 0,
    delayed: counts.delayed || 0,
    paused: counts.paused || 0,
  };
}

/**
 * Calculate processing rate for a queue (jobs per minute)
 */
async function calculateProcessingRate(queue: Queue): Promise<number> {
  try {
    // Get completed jobs from the last 5 minutes
    const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
    const completedJobs = await queue.getJobs(['completed'], 0, 999);
    
    const recentCompletedJobs = completedJobs.filter(
      (job) => job.finishedOn && job.finishedOn >= fiveMinutesAgo
    );
    
    // Calculate rate (jobs per minute)
    return recentCompletedJobs.length / 5;
  } catch (error) {
    log.error('Failed to calculate processing rate', {
      queue: queue.name,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return 0;
  }
}

/**
 * Calculate average job latency (processing time in ms)
 */
async function calculateAverageLatency(queue: Queue): Promise<number> {
  try {
    const completedJobs = await queue.getJobs(['completed'], 0, 99);
    
    if (completedJobs.length === 0) {
      return 0;
    }
    
    const latencies = completedJobs
      .filter((job) => job.processedOn && job.finishedOn)
      .map((job) => job.finishedOn! - job.processedOn!);
    
    if (latencies.length === 0) {
      return 0;
    }
    
    return latencies.reduce((sum, lat) => sum + lat, 0) / latencies.length;
  } catch (error) {
    log.error('Failed to calculate average latency', {
      queue: queue.name,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return 0;
  }
}

/**
 * Calculate failure rate (percentage)
 */
async function calculateFailureRate(queue: Queue): Promise<number> {
  try {
    const counts = await queue.getJobCounts();
    const total = (counts.completed || 0) + (counts.failed || 0);
    
    if (total === 0) {
      return 0;
    }
    
    return ((counts.failed || 0) / total) * 100;
  } catch (error) {
    log.error('Failed to calculate failure rate', {
      queue: queue.name,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return 0;
  }
}

/**
 * Get comprehensive metrics for a specific queue
 */
export async function getQueueMetrics(queueName: string): Promise<QueueMetrics> {
  const queue = getQueue(queueName);
  if (!queue) {
    throw new NotFoundError('Queue not found.', 'Queue');
  }

  const [jobCounts, isPaused, processingRate, averageLatency, failureRate] =
    await Promise.all([
      getQueueJobCounts(queueName),
      queue.isPaused(),
      calculateProcessingRate(queue),
      calculateAverageLatency(queue),
      calculateFailureRate(queue),
    ]);

  // Get worker count (BullMQ doesn't expose this directly, use active jobs as proxy)
  const workers = {
    active: jobCounts.active,
    total: jobCounts.active, // Approximate: active workers process active jobs
  };

  return {
    name: queueName,
    jobCounts,
    isPaused,
    processingRate,
    averageLatency,
    failureRate,
    workers: {
      active: workers.active,
      total: workers.total,
    },
  };
}

/**
 * Get metrics for all queues
 */
export async function getAllQueueMetrics(): Promise<QueueMetrics[]> {
  const queueNames = getAllQueueNames();
  
  const metricsPromises = queueNames.map((name) =>
    getQueueMetrics(name).catch((error) => {
      log.error('Failed to get queue metrics', {
        queue: name,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    })
  );

  const metrics = await Promise.all(metricsPromises);
  return metrics.filter((m): m is QueueMetrics => m !== null);
}

/**
 * Get system-wide metrics
 */
export async function getSystemMetrics(): Promise<SystemMetrics> {
  const allMetrics = await getAllQueueMetrics();
  
  const totalJobs = allMetrics.reduce(
    (sum, m) => 
      sum + 
      m.jobCounts.waiting + 
      m.jobCounts.active + 
      m.jobCounts.completed + 
      m.jobCounts.failed + 
      m.jobCounts.delayed,
    0
  );
  
  const activeJobs = allMetrics.reduce((sum, m) => sum + m.jobCounts.active, 0);
  const completedJobs = allMetrics.reduce((sum, m) => sum + m.jobCounts.completed, 0);
  const failedJobs = allMetrics.reduce((sum, m) => sum + m.jobCounts.failed, 0);
  
  const overallProcessingRate = allMetrics.reduce((sum, m) => sum + m.processingRate, 0);
  const totalProcessed = completedJobs + failedJobs;
  const overallFailureRate = totalProcessed > 0 ? (failedJobs / totalProcessed) * 100 : 0;
  
  // Health checks
  const issues: string[] = [];
  let healthy = true;
  
  for (const metrics of allMetrics) {
    // Check for high failure rate
    if (metrics.failureRate > 10) {
      issues.push(`Queue '${metrics.name}' has high failure rate: ${metrics.failureRate.toFixed(1)}%`);
      healthy = false;
    }
    
    // Check for stalled queues (no processing activity)
    if (metrics.jobCounts.active === 0 && metrics.jobCounts.waiting > 10) {
      issues.push(`Queue '${metrics.name}' may be stalled (${metrics.jobCounts.waiting} waiting jobs, 0 active)`);
      healthy = false;
    }
    
    // Check for paused queues
    if (metrics.isPaused) {
      issues.push(`Queue '${metrics.name}' is paused`);
      healthy = false;
    }
    
    // Check for excessive failed jobs
    if (metrics.jobCounts.failed > 100) {
      issues.push(`Queue '${metrics.name}' has many failed jobs: ${metrics.jobCounts.failed}`);
      healthy = false;
    }
  }
  
  return {
    totalJobs,
    activeJobs,
    completedJobs,
    failedJobs,
    queueCount: allMetrics.length,
    overallProcessingRate,
    overallFailureRate,
    healthy,
    issues,
  };
}

/**
 * Get job details by ID
 */
export async function getJobDetails(
  queueName: string,
  jobId: string,
  workspaceId: string
): Promise<JobDetails | null> {
  const queue = getQueue(queueName);
  if (!queue) {
    throw new NotFoundError('Queue not found.', 'Queue');
  }

  const job = await queue.getJob(jobId);
  if (!job || !belongsToWorkspace(job.data, workspaceId)) {
    return null;
  }

  let status: JobDetails['status'] = 'waiting';
  if (await job.isCompleted()) status = 'completed';
  else if (await job.isFailed()) status = 'failed';
  else if (await job.isActive()) status = 'active';
  else if (await job.isDelayed()) status = 'delayed';

  return {
    id: job.id!,
    name: job.name,
    queueName,
    status,
    data: job.data,
    progress: typeof job.progress === 'number' ? job.progress : 0,
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts.attempts || 3,
    timestamp: new Date(job.timestamp),
    processedOn: job.processedOn ? new Date(job.processedOn) : undefined,
    finishedOn: job.finishedOn ? new Date(job.finishedOn) : undefined,
    failedReason: job.failedReason,
    delay: job.opts.delay,
  };
}

/**
 * Get a workspace's recent jobs from a queue
 */
export async function getRecentJobs(
  queueName: string,
  status: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed',
  workspaceId: string,
  pageRequest: PageRequest
): Promise<Page<JobDetails>> {
  const queue = getQueue(queueName);
  if (!queue) {
    throw new NotFoundError('Queue not found.', 'Queue');
  }

  const scannedJobs = await queue.getJobs([status], 0, WORKSPACE_JOB_SCAN_LIMIT - 1);
  const { items, pagination } = pageOfArray(
    scannedJobs.filter((job) => job && belongsToWorkspace(job.data, workspaceId)),
    pageRequest
  );

  const detailsPromises = items.map((job) => 
    getJobDetails(queueName, job.id!, workspaceId).catch(() => null)
  );
  
  const details = await Promise.all(detailsPromises);
  return { items: details.filter((d): d is JobDetails => d !== null), pagination };
}

/**
 * Get workspace-specific job metrics
 * Filters jobs by workspaceId in the job data
 */
export async function getWorkspaceJobMetrics(workspaceId: string): Promise<{
  totalJobs: number;
  activeJobs: number;
  completedJobs: number;
  failedJobs: number;
  byQueue: Record<string, { active: number; completed: number; failed: number }>;
}> {
  const queueNames = getAllQueueNames();
  const byQueue: Record<string, { active: number; completed: number; failed: number }> = {};
  
  let totalJobs = 0;
  let activeJobs = 0;
  let completedJobs = 0;
  let failedJobs = 0;
  
  for (const queueName of queueNames) {
    const queue = getQueue(queueName);
    if (!queue) continue;
    
    // Get jobs from different states
    const [active, completed, failed] = await Promise.all([
      queue.getJobs(['active'], 0, 999),
      queue.getJobs(['completed'], 0, 999),
      queue.getJobs(['failed'], 0, 999),
    ]);
    
    // Filter by workspaceId
    const filterByWorkspace = (jobs: Job[]) =>
      jobs.filter((job) => job.data?.workspaceId === workspaceId);
    
    const activeFiltered = filterByWorkspace(active);
    const completedFiltered = filterByWorkspace(completed);
    const failedFiltered = filterByWorkspace(failed);
    
    byQueue[queueName] = {
      active: activeFiltered.length,
      completed: completedFiltered.length,
      failed: failedFiltered.length,
    };
    
    totalJobs += activeFiltered.length + completedFiltered.length + failedFiltered.length;
    activeJobs += activeFiltered.length;
    completedJobs += completedFiltered.length;
    failedJobs += failedFiltered.length;
  }
  
  return {
    totalJobs,
    activeJobs,
    completedJobs,
    failedJobs,
    byQueue,
  };
}
