// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, paginationQuerySchema } from './common';

export const jobStatusSchema = z.enum(['waiting', 'active', 'completed', 'failed', 'delayed']);

export const jobSchema = z.object({
  id: z.string(),
  name: z.string(),
  queueName: z.string(),
  status: jobStatusSchema,
  data: z.record(z.string(), z.unknown()),
  progress: z.number(),
  attemptsMade: z.number(),
  maxAttempts: z.number(),
  timestamp: dateTimeSchema,
  processedOn: dateTimeSchema.nullable(),
  finishedOn: dateTimeSchema.nullable(),
  failedReason: z.string().nullable(),
  delay: z.number().nullable(),
});

export const listJobsQuerySchema = paginationQuerySchema.extend({
  status: jobStatusSchema.default('active'),
});

export const workspaceJobMetricsSchema = z.object({
  totalJobs: z.number(),
  activeJobs: z.number(),
  completedJobs: z.number(),
  failedJobs: z.number(),
  byQueue: z.record(
    z.string(),
    z.object({ active: z.number(), completed: z.number(), failed: z.number() })
  ),
});

export const workspaceRateLimitsSchema = z.record(
  z.string(),
  z.object({
    used: z.number(),
    remaining: z.number(),
    limit: z.number(),
    resetAt: dateTimeSchema,
  })
);

export const deadLetterJobSchema = z.object({
  id: z.string(),
  originalQueue: z.string(),
  originalJobId: z.string(),
  originalJobName: z.string(),
  failureReason: z.string(),
  failedAt: dateTimeSchema,
  attemptsMade: z.number(),
});

export const deadLetterStatsSchema = z.object({
  total: z.number(),
  byQueue: z.record(z.string(), z.number()),
  byJobName: z.record(z.string(), z.number()),
  recent: z.array(
    z.object({
      jobId: z.string(),
      originalQueue: z.string(),
      originalJobName: z.string(),
      failureReason: z.string(),
      failedAt: dateTimeSchema,
    })
  ),
});

export const deadLetterRetrySchema = z.object({ message: z.string(), newJobId: z.string() });

export const queueMetricsSchema = z.object({
  name: z.string(),
  jobCounts: z.object({
    waiting: z.number(),
    active: z.number(),
    completed: z.number(),
    failed: z.number(),
    delayed: z.number(),
    paused: z.number(),
  }),
  isPaused: z.boolean(),
  processingRate: z.number(),
  averageLatency: z.number(),
  failureRate: z.number(),
  workers: z.object({ active: z.number(), total: z.number() }),
});

export const systemMetricsSchema = z.object({
  totalJobs: z.number(),
  activeJobs: z.number(),
  completedJobs: z.number(),
  failedJobs: z.number(),
  queueCount: z.number(),
  overallProcessingRate: z.number(),
  overallFailureRate: z.number(),
  healthy: z.boolean(),
  issues: z.array(z.string()),
});

export const queueHealthSchema = z.object({
  healthy: z.boolean(),
  queues: z.array(
    z.object({
      name: z.string(),
      status: z.enum(['active', 'paused', 'error']),
      jobCounts: z
        .object({
          waiting: z.number(),
          active: z.number(),
          completed: z.number(),
          failed: z.number(),
          delayed: z.number(),
        })
        .nullable(),
    })
  ),
});
