import { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../errors';

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetAt: number;
  };
}

const store: RateLimitStore = {};
let nextLimiterId = 0;

// Clean up expired entries every 5 minutes
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  Object.keys(store).forEach(key => {
    if (store[key].resetAt < now) {
      delete store[key];
    }
  });
}, 5 * 60 * 1000);
cleanupTimer.unref?.();

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  skipSuccessfulRequests?: boolean;
}

/**
 * Simple in-memory rate limiter.
 * For production, consider using Redis-backed rate limiting.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max, message = 'Too many requests, please try again later.', skipSuccessfulRequests = false } = options;
  const limiterId = nextLimiterId++;

  return (req: Request, res: Response, next: NextFunction): void => {
    // Count per signed-in user where known: people behind one proxy share an IP address
    const client = req.userId || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${limiterId}:${client}`;
    const now = Date.now();
    
    // Initialize or get existing rate limit data
    if (!store[key] || store[key].resetAt < now) {
      store[key] = {
        count: 0,
        resetAt: now + windowMs,
      };
    }

    // Increment request count
    store[key].count++;

    // Check if limit exceeded
    if (store[key].count > max) {
      const retryAfter = Math.ceil((store[key].resetAt - now) / 1000);
      next(new RateLimitError(message, retryAfter));
      return;
    }

    // Add rate limit headers
    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(Math.max(0, max - store[key].count)));
    res.set('X-RateLimit-Reset', new Date(store[key].resetAt).toISOString());

    // If configured to skip successful requests, decrement on success
    if (skipSuccessfulRequests) {
      const originalSend = res.send;
      res.send = function (body: unknown) {
        if (res.statusCode < 400) {
          store[key].count = Math.max(0, store[key].count - 1);
        }
        return originalSend.call(this, body);
      };
    }

    next();
  };
}

// Authentication rate limiter: 5 attempts per 15 minutes
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: 'Too many authentication attempts. Please try again after 15 minutes.',
  skipSuccessfulRequests: true,
});

// Counts refused renewals only. The login is not guessable; this limits pointless work.
export const renewRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests. Please try again later.',
  skipSuccessfulRequests: true,
});

// Counts wrong passwords only. Used after `authenticate`, so it counts per user
export const passwordChangeRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many attempts. Please try again after 15 minutes.',
  skipSuccessfulRequests: true,
});

export const verificationEmailRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 3,
  message: 'Too many emails were requested. Please try again after 15 minutes.',
});

export const passwordResetRequestRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password reset requests. Please try again later.',
});

export const passwordResetSubmitRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password reset attempts. Please try again later.',
});

// OAuth rate limiter: 30 requests per 15 minutes. One connection uses up to five.
export const oauthRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  message: 'Too many OAuth requests. Please try again later.',
});

// Upload rate limiter: 20 uploads per 10 minutes
export const uploadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 20,
  message: 'Too many upload requests. Please try again later.',
});
