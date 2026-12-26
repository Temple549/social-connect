import mongoose from 'mongoose';

const DEFAULT_TEST_MONGODB_URI =
  'mongodb://127.0.0.1:27017/socialconnect_test?directConnection=true';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Refuse any MongoDB URI that could point at real data.
 * The URI is never included in the error because it may contain credentials.
 */
export function assertSafeTestMongoUri(uri: string): void {
  const match = /^mongodb:\/\/(?:[^@/]*@)?([^@/?]+)\/([A-Za-z0-9_-]+)(?:\?.*)?$/.exec(uri);
  const hosts = match?.[1].split(',').map((host) => host.replace(/:\d+$/, '')) ?? [];

  if (!match || !hosts.every((host) => LOOPBACK_HOSTS.has(host))) {
    throw new Error('Refusing to run tests: the test database must be on this machine.');
  }
  if (!match[2].endsWith('_test')) {
    throw new Error('Refusing to run tests: the test database name must end in "_test".');
  }
}

/**
 * Set every variable the backend reads before dotenv loads backend/.env.
 * dotenv never overrides existing variables, so real credentials stay unused.
 */
export function applyTestEnvironment(environment: NodeJS.ProcessEnv = process.env): void {
  const mongoUri = environment.TEST_MONGODB_URI || DEFAULT_TEST_MONGODB_URI;
  assertSafeTestMongoUri(mongoUri);

  const redisHost = environment.TEST_REDIS_HOST || '127.0.0.1';
  if (!LOOPBACK_HOSTS.has(redisHost)) {
    throw new Error('Refusing to run tests: the test Redis server must be on this machine.');
  }

  Object.assign(environment, {
    NODE_ENV: 'test',
    API_VERSION: 'v1',
    MONGODB_URI: mongoUri,
    JWT_ACCESS_SECRET: 'test-only-jwt-secret',
    JWT_ACCESS_EXPIRES_IN: '10m',
    FRONTEND_URL: 'http://localhost:3000',
    CLOUDINARY_CLOUD_NAME: 'test-cloud',
    CLOUDINARY_API_KEY: 'test-key',
    CLOUDINARY_API_SECRET: 'test-secret',
    META_APP_ID: 'test-app-id',
    META_APP_SECRET: 'test-app-secret',
    META_OAUTH_REDIRECT_URI: 'http://localhost:5000/api/v1/social-accounts/meta/callback',
    META_API_VERSION: 'v26.0',
    META_LOGIN_CONFIG_ID: '',
    META_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    RESEND_API_KEY: 'test-resend-key',
    // Empty on purpose: the email client stops before making a network call.
    MAIL_FROM: '',
    REDIS_HOST: redisHost,
    REDIS_PORT: environment.TEST_REDIS_PORT || '6379',
    REDIS_PASSWORD: '',
    REDIS_DB: environment.TEST_REDIS_DB || '15',
    REDIS_MAX_RETRIES: '3',
    OPERATOR_USER_IDS: '',
    TRUSTED_PROXIES: '',
    ALERT_EMAIL: '',
  });
}

/**
 * Connect to the test database, re-checking the URI in case setup was skipped.
 * Suites run in parallel, so one that drops its database must use its own name.
 */
export async function connectTestDatabase(databaseName?: `${string}_test`): Promise<void> {
  const uri = process.env.MONGODB_URI ?? '';
  assertSafeTestMongoUri(uri);
  await mongoose.connect(uri, databaseName ? { dbName: databaseName } : {});
}
