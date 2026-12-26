import Redis, { RedisOptions } from 'ioredis';
import { log } from './logger';

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD;
const REDIS_DB = parseInt(process.env.REDIS_DB || '0', 10);
const REDIS_MAX_RETRIES = parseInt(process.env.REDIS_MAX_RETRIES || '3', 10);

const redisConfig: RedisOptions = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
  db: REDIS_DB,
  maxRetriesPerRequest: REDIS_MAX_RETRIES,
  retryStrategy(times: number) {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  enableReadyCheck: true,
  lazyConnect: true,
};

let redisClient: Redis | null = null;

/**
 * Get or create the Redis client instance
 */
export async function getRedisClient(): Promise<Redis> {
  if (!redisClient) {
    redisClient = new Redis(redisConfig);

    redisClient.on('error', (error) => {
      log.error('Redis connection error', { error: error.message });
    });

    redisClient.on('connect', () => {
      log.info('Redis client connected', {
        host: REDIS_HOST,
        port: REDIS_PORT,
        db: REDIS_DB,
      });
    });

    redisClient.on('ready', () => {
      log.info('Redis client ready');
    });

    redisClient.on('close', () => {
      log.warn('Redis connection closed');
    });

    redisClient.on('reconnecting', () => {
      log.info('Redis client reconnecting');
    });

    try {
      await redisClient.connect();
      await redisClient.ping();
      log.info('Redis connection verified');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      log.error('Failed to connect to Redis', {
        error: errorMessage,
        host: REDIS_HOST,
        port: REDIS_PORT,
        troubleshooting: 'Ensure Redis is running or set up Redis using Docker: docker run -d -p 6379:6379 redis:7-alpine',
      });
      
      // Clean up the failed client
      if (redisClient) {
        redisClient.disconnect();
        redisClient = null;
      }
      
      throw new Error(`Redis connection failed: ${errorMessage}. Background jobs will not be available.`);
    }
  }

  return redisClient;
}

/**
 * Close the Redis connection
 */
export async function closeRedisConnection(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    log.info('Redis connection closed');
  }
}

/**
 * Check if Redis is connected
 */
export function isRedisConnected(): boolean {
  return redisClient !== null && redisClient.status === 'ready';
}

/**
 * Get Redis connection configuration (for BullMQ)
 */
export function getRedisConnectionConfig(): RedisOptions {
  return { ...redisConfig };
}
