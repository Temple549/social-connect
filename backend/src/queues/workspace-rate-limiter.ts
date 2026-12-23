import { getRedisClient } from '../config/redis';
import { log } from '../config/logger';

/**
 * Rate limiter configuration per queue type
 */
const RATE_LIMITS = {
  // Scheduled publishing: max 100 scheduled posts per hour per workspace
  'scheduled-publishing': {
    maxJobs: 100,
    windowMs: 60 * 60 * 1000, // 1 hour
  },
  // Analytics sync: max 200 sync requests per hour per workspace
  'analytics-sync': {
    maxJobs: 200,
    windowMs: 60 * 60 * 1000, // 1 hour
  },
  // Comment sync: max 200 sync requests per hour per workspace
  'comment-sync': {
    maxJobs: 200,
    windowMs: 60 * 60 * 1000, // 1 hour
  },
} as const;

/**
 * Check if a workspace can create a job in a specific queue
 */
export async function checkWorkspaceRateLimit(
  workspaceId: string,
  queueName: string
): Promise<{
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  limit: number;
}> {
  try {
    const config = RATE_LIMITS[queueName as keyof typeof RATE_LIMITS];
    
    // If no rate limit configured for this queue, allow
    if (!config) {
      return {
        allowed: true,
        remaining: Infinity,
        resetAt: new Date(Date.now() + 60 * 60 * 1000),
        limit: Infinity,
      };
    }

    const redis = await getRedisClient();
    const key = `rate-limit:${queueName}:${workspaceId}`;
    const now = Date.now();
    const windowStart = now - config.windowMs;

    // Use Redis sorted set with timestamps as scores
    // Remove old entries outside the window
    await redis.zremrangebyscore(key, 0, windowStart);

    // Count entries in current window
    const count = await redis.zcard(key);

    if (count >= config.maxJobs) {
      // Get the oldest entry to calculate reset time
      const oldest = await redis.zrange(key, 0, 0, 'WITHSCORES');
      const resetAt = oldest.length > 1 
        ? new Date(parseInt(oldest[1]) + config.windowMs)
        : new Date(now + config.windowMs);

      log.warn('Workspace rate limit exceeded', {
        workspaceId,
        queueName,
        count,
        limit: config.maxJobs,
      });

      return {
        allowed: false,
        remaining: 0,
        resetAt,
        limit: config.maxJobs,
      };
    }

    return {
      allowed: true,
      remaining: config.maxJobs - count,
      resetAt: new Date(now + config.windowMs),
      limit: config.maxJobs,
    };
  } catch (error) {
    log.error('Rate limit check failed', {
      workspaceId,
      queueName,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    
    // On error, allow the job to proceed (fail open)
    return {
      allowed: true,
      remaining: 0,
      resetAt: new Date(Date.now() + 60 * 60 * 1000),
      limit: 0,
    };
  }
}

/**
 * Record a job creation for rate limiting
 */
export async function recordJobCreation(
  workspaceId: string,
  queueName: string,
  jobId: string
): Promise<void> {
  try {
    const config = RATE_LIMITS[queueName as keyof typeof RATE_LIMITS];
    
    // If no rate limit configured, skip recording
    if (!config) {
      return;
    }

    const redis = await getRedisClient();
    const key = `rate-limit:${queueName}:${workspaceId}`;
    const now = Date.now();

    // Add job with current timestamp as score
    await redis.zadd(key, now, jobId);
    
    // Set expiry on the key (cleanup old keys)
    await redis.expire(key, Math.ceil(config.windowMs / 1000) + 60);

    log.debug('Job creation recorded for rate limiting', {
      workspaceId,
      queueName,
      jobId,
    });
  } catch (error) {
    log.error('Failed to record job creation', {
      workspaceId,
      queueName,
      jobId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    // Don't throw - recording failure shouldn't block job creation
  }
}

/**
 * Get current rate limit status for a workspace
 */
export async function getWorkspaceRateLimitStatus(
  workspaceId: string
): Promise<
  Record<
    string,
    {
      used: number;
      remaining: number;
      limit: number;
      resetAt: Date;
    }
  >
> {
  const status: Record<
    string,
    { used: number; remaining: number; limit: number; resetAt: Date }
  > = {};

  for (const [queueName, config] of Object.entries(RATE_LIMITS)) {
    try {
      const redis = await getRedisClient();
      const key = `rate-limit:${queueName}:${workspaceId}`;
      const now = Date.now();
      const windowStart = now - config.windowMs;

      // Clean up old entries
      await redis.zremrangebyscore(key, 0, windowStart);

      // Count current entries
      const count = await redis.zcard(key);

      // Get oldest entry for reset time
      const oldest = await redis.zrange(key, 0, 0, 'WITHSCORES');
      const resetAt =
        oldest.length > 1
          ? new Date(parseInt(oldest[1]) + config.windowMs)
          : new Date(now + config.windowMs);

      status[queueName] = {
        used: count,
        remaining: Math.max(0, config.maxJobs - count),
        limit: config.maxJobs,
        resetAt,
      };
    } catch (error) {
      log.error('Failed to get rate limit status', {
        workspaceId,
        queueName,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      status[queueName] = {
        used: 0,
        remaining: config.maxJobs,
        limit: config.maxJobs,
        resetAt: new Date(Date.now() + config.windowMs),
      };
    }
  }

  return status;
}

/**
 * Reset rate limit for a workspace (admin operation)
 */
export async function resetWorkspaceRateLimit(
  workspaceId: string,
  queueName?: string
): Promise<void> {
  try {
    const redis = await getRedisClient();

    if (queueName) {
      // Reset specific queue
      const key = `rate-limit:${queueName}:${workspaceId}`;
      await redis.del(key);
      log.info('Rate limit reset for workspace and queue', { workspaceId, queueName });
    } else {
      // Reset all queues for workspace
      const queues = Object.keys(RATE_LIMITS);
      const keys = queues.map((q) => `rate-limit:${q}:${workspaceId}`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
      log.info('All rate limits reset for workspace', { workspaceId });
    }
  } catch (error) {
    log.error('Failed to reset rate limit', {
      workspaceId,
      queueName,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Middleware-style function to enforce rate limits
 */
export async function enforceWorkspaceRateLimit(
  workspaceId: string,
  queueName: string
): Promise<void> {
  const result = await checkWorkspaceRateLimit(workspaceId, queueName);

  if (!result.allowed) {
    const error = new Error(
      `Rate limit exceeded for queue '${queueName}'. Limit: ${result.limit} jobs per hour. Try again at ${result.resetAt.toISOString()}`
    ) as Error & { status: number; code: string; resetAt: Date };
    error.status = 429;
    error.code = 'RATE_LIMIT_EXCEEDED';
    error.resetAt = result.resetAt;
    throw error;
  }
}
