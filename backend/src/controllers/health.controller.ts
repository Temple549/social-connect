import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { isRedisConnected } from '../config/redis';

const MONGODB_TIMEOUT_MS = 2_000;

async function mongodbAnswers(): Promise<boolean> {
  const { db } = mongoose.connection;
  if (mongoose.connection.readyState !== 1 || !db) return false;
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      db.admin().ping().then(() => true),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), MONGODB_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * For Docker and load balancers. Without MongoDB nothing works, so that is unhealthy.
 * Without Redis the API still works and due posts wait, so that is only degraded.
 */
export async function healthController(_req: Request, res: Response): Promise<void> {
  const mongodb = await mongodbAnswers();
  const redis = isRedisConnected();
  res
    .status(mongodb ? 200 : 503)
    .set('Cache-Control', 'no-store')
    .json({
      status: !mongodb ? 'unavailable' : redis ? 'ok' : 'degraded',
      mongodb: mongodb ? 'up' : 'down',
      redis: redis ? 'up' : 'down',
    });
}
