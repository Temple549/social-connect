/** Tests change these before the app is loaded; nothing else should. */
export const rateLimitConfig = {
  /** Start of every key in Redis. */
  prefix: 'attempts',
  newAccountsPerHour: 20,
  /** Redis gets this long for an answer. After that the attempts are counted in memory. */
  redisTimeoutMs: 500,
};
