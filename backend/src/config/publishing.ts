/** Timings for publishing. Tests shorten them; nothing else should change them at run time. */
export const publishingConfig = {
  /** How long a worker owns a publication before others may treat it as abandoned. */
  leaseMs: 120_000,
  heartbeatMs: 30_000,
  /** Must stay well below leaseMs, so a call cannot outlive the lease that covers it. */
  requestTimeoutMs: 30_000,
  /** Wait between two checks of an Instagram container inside one attempt. */
  containerPollMs: 5_000,

  maxAttempts: 5,
  retryBaseMs: 60_000,
  retryMaxMs: 15 * 60_000,
  /** Give up instead of waiting longer than this when Meta says when to come back. */
  maxRetryAfterMs: 6 * 60 * 60_000,

  /** Waits before each check of an unclear result. After the last one the user must decide. */
  reconcileDelaysMs: [30_000, 120_000, 300_000],

  /** Longest wait for Redis. It retries for much longer on its own, and MongoDB already has the data. */
  queueTimeoutMs: 2_000,

  recoveryIntervalMs: 30_000,
  /** Recovery makes sure a job exists for everything due within this time. */
  recoveryHorizonMs: 10 * 60_000,
  /** A post later than this is failed for the user to reschedule, never published. */
  maxLatenessMs: 60 * 60_000,
};
