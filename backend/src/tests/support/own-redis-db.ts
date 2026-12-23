/**
 * Import this first in a suite that empties Redis or runs the real publishing worker.
 * Suites run in parallel, so it must not share a Redis database with the others.
 */
process.env.REDIS_DB = '14';
