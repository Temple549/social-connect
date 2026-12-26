/** Settings of an imaginary public server. All of them are made up. */
export const PRODUCTION_SETTINGS = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://social:Zx81-long-and-random@cluster0.abcde.mongodb.net/socialconnect?retryWrites=true',
  JWT_ACCESS_SECRET: 'f'.repeat(64),
  META_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  META_APP_ID: '1234567890',
  META_APP_SECRET: 'a'.repeat(32),
  META_OAUTH_REDIRECT_URI: 'https://api.mamabakes.com/api/v1/social-accounts/meta/callback',
  CLOUDINARY_CLOUD_NAME: 'mama',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'Abc-Def-123',
  RESEND_API_KEY: 're_AbCdEf123456',
  MAIL_FROM: 'Social Connect <hello@mamabakes.com>',
  ALERT_EMAIL: 'owner@mamabakes.com',
  FRONTEND_URL: 'https://app.mamabakes.com',
  REDIS_HOST: 'redis.internal',
  TRUSTED_PROXIES: '1',
};
