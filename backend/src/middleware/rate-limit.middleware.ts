import { createHash } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { log } from '../config/logger';
import { rateLimitConfig } from '../config/rate-limits';
import { getRedisClient, isRedisConnected } from '../config/redis';
import { RateLimitError } from '../errors';
import { visitorOf } from '../utils/client-address';
import { within } from '../utils/within';

const MINUTE = 60_000;

interface Attempts {
  count: number;
  /** Until the count starts again. */
  waitMs: number;
}

/** Both steps in one, so a count can never stay without an end. */
const COUNT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('PTTL', KEYS[1])}`;
/** A count that ended meanwhile must not come back, below zero and without an end. */
const GIVE_BACK = `
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then redis.call('DECR', KEYS[1]) end
return 1`;

/** Used while Redis is away: nobody is locked out, and nothing is unlimited. */
const memory = new Map<string, { count: number; endsAt: number }>();
setInterval(() => {
  for (const [key, { endsAt }] of memory) if (endsAt <= Date.now()) memory.delete(key);
}, 5 * MINUTE).unref();

function countInMemory(key: string, windowMs: number): Attempts {
  const now = Date.now();
  const known = memory.get(key);
  const entry = known && known.endsAt > now ? known : { count: 0, endsAt: now + windowMs };
  entry.count += 1;
  memory.set(key, entry);
  return { count: entry.count, waitMs: entry.endsAt - now };
}

async function inRedis(script: string, key: string, ...values: number[]): Promise<unknown> {
  const redis = await getRedisClient();
  return within(rateLimitConfig.redisTimeoutMs, redis.eval(script, 1, key, ...values), 'Redis');
}

/** Counts one attempt, and returns how to take it back. */
async function countAttempt(key: string, windowMs: number): Promise<Attempts & { giveBack: () => void }> {
  if (isRedisConnected()) {
    try {
      const [count, waitMs] = (await inRedis(COUNT, key, windowMs)) as [number, number];
      const giveBack = () => void inRedis(GIVE_BACK, key).catch(() => undefined);
      return { count, waitMs, giveBack };
    } catch (error) {
      log.warn('Attempts are counted in memory, because Redis did not answer', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
  const giveBack = () => {
    const entry = memory.get(key);
    if (entry && entry.count > 0) entry.count -= 1;
  };
  return { ...countInMemory(key, windowMs), giveBack };
}

export interface RateLimitOptions {
  /** Part of the key, so every limit needs its own. */
  name: string;
  windowMs: number;
  max: number;
  message: string;
  /** Count only requests that fail. */
  onlyFailures?: boolean;
  /**
   * Count per visitor and email address. Many people share one address, above all in mobile
   * networks; a mistake of one must not lock out the others.
   */
  perEmail?: boolean;
}

/** Signed-in people are counted by who they are, everybody else by address. */
function whoAsks(req: Request, perEmail: boolean): string {
  if (req.userId) return `user:${req.userId}`;
  const visitor = visitorOf(req.ip ?? req.socket.remoteAddress);
  const email: unknown = perEmail ? (req.body as { email?: unknown } | undefined)?.email : undefined;
  if (typeof email !== 'string') return visitor;
  return `${visitor}:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)}`;
}

/** Attempts are kept in Redis, so all servers share them and a restart forgets nothing. */
export function createRateLimiter({ name, windowMs, max, message, onlyFailures = false, perEmail = false }: RateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const key = `${rateLimitConfig.prefix}:${name}:${whoAsks(req, perEmail)}`;
    const { count, waitMs, giveBack } = await countAttempt(key, windowMs);
    if (count > max) {
      next(new RateLimitError(message, Math.max(1, Math.ceil(waitMs / 1000))));
      return;
    }
    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(max - count));
    res.set('X-RateLimit-Reset', new Date(Date.now() + waitMs).toISOString());
    if (onlyFailures) {
      res.once('finish', () => {
        if (res.statusCode < 400) giveBack();
      });
    }
    next();
  };
}

const TOO_MANY_SIGN_INS = 'Too many authentication attempts. Please try again after 15 minutes.';

/** Wrong passwords for one account, and for all accounts together. */
export const signInRateLimiters = [
  createRateLimiter({ name: 'sign-in', windowMs: 15 * MINUTE, max: 5, message: TOO_MANY_SIGN_INS, onlyFailures: true, perEmail: true }),
  createRateLimiter({ name: 'sign-in-all', windowMs: 15 * MINUTE, max: 50, message: TOO_MANY_SIGN_INS, onlyFailures: true }),
];

/**
 * The name the mobile app's routes use. When its branch is joined (R6 part 2), they change to
 * `signInRateLimiters` and `newAccountRateLimiter`, and this goes.
 */
export const authRateLimiter = signInRateLimiters;

/** Every new account sends an email. */
export const newAccountRateLimiter = createRateLimiter({
  name: 'new-account',
  windowMs: 60 * MINUTE,
  max: rateLimitConfig.newAccountsPerHour,
  message: 'Too many new accounts from this address. Please try again in an hour.',
});

// The login is not guessable; this limits pointless work.
export const renewRateLimiter = createRateLimiter({
  name: 'renew',
  windowMs: 15 * MINUTE,
  max: 100,
  message: 'Too many requests. Please try again later.',
  onlyFailures: true,
});

// Used after `authenticate`, so it counts per user
export const passwordChangeRateLimiter = createRateLimiter({
  name: 'password-change',
  windowMs: 15 * MINUTE,
  max: 5,
  message: 'Too many attempts. Please try again after 15 minutes.',
  onlyFailures: true,
});

export const verificationEmailRateLimiter = createRateLimiter({
  name: 'verification-email',
  windowMs: 15 * MINUTE,
  max: 3,
  message: 'Too many emails were requested. Please try again after 15 minutes.',
});

const TOO_MANY_RESETS = 'Too many password reset requests. Please try again later.';

export const passwordResetRequestRateLimiters = [
  createRateLimiter({ name: 'reset-request', windowMs: 15 * MINUTE, max: 5, message: TOO_MANY_RESETS, perEmail: true }),
  createRateLimiter({ name: 'reset-request-all', windowMs: 15 * MINUTE, max: 30, message: TOO_MANY_RESETS }),
];

export const passwordResetSubmitRateLimiter = createRateLimiter({
  name: 'reset-submit',
  windowMs: 15 * MINUTE,
  max: 5,
  message: 'Too many password reset attempts. Please try again later.',
});

// One connection uses up to five.
export const oauthRateLimiter = createRateLimiter({
  name: 'connect-account',
  windowMs: 15 * MINUTE,
  max: 30,
  message: 'Too many OAuth requests. Please try again later.',
});

export const uploadRateLimiter = createRateLimiter({
  name: 'upload',
  windowMs: 10 * MINUTE,
  max: 20,
  message: 'Too many upload requests. Please try again later.',
});
