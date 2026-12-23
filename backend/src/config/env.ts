import dotenv from 'dotenv';
import type { SignOptions } from 'jsonwebtoken';

dotenv.config();

if (!process.env.MONGODB_URI) {
  throw new Error("Invalid MONGODB_URI");
}
if (!process.env.JWT_ACCESS_SECRET) {
  throw new Error("Invalid JWT_ACCESS_SECRET");
}
if (!process.env.CLOUDINARY_CLOUD_NAME) {
  throw new Error("Invalid CLOUDINARY_CLOUD_NAME");
}
if (!process.env.CLOUDINARY_API_KEY) {
  throw new Error("Invalid CLOUDINARY_API_KEY");
}
if (!process.env.CLOUDINARY_API_SECRET) {
  throw new Error("Invalid CLOUDINARY_API_SECRET");
}
if (!process.env.META_APP_ID) {
  throw new Error("Invalid META_APP_ID");
}
if (!process.env.META_APP_SECRET) {
  throw new Error("Invalid META_APP_SECRET");
}
const metaTokenEncryptionKey = process.env.META_TOKEN_ENCRYPTION_KEY;
if (
  !metaTokenEncryptionKey ||
  !/^[A-Za-z0-9+/]+={0,2}$/.test(metaTokenEncryptionKey) ||
  Buffer.from(metaTokenEncryptionKey, 'base64').length !== 32
) {
  throw new Error('Invalid META_TOKEN_ENCRYPTION_KEY: it must be exactly 32 bytes in base64.');
}

// Validate Resend configuration
if (!process.env.RESEND_API_KEY) {
  throw new Error('Invalid RESEND_API_KEY');
}

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  API_VERSION: process.env.API_VERSION || 'v1',

  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME || 'socialconnect',

  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
  JWT_ACCESS_EXPIRES_IN: (process.env.JWT_ACCESS_EXPIRES_IN || '10m') as SignOptions['expiresIn'],

  FRONTEND_URL: process.env.FRONTEND_URL,
  
  // Resend Email Configuration
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  MAIL_FROM: process.env.MAIL_FROM,

  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,

  META_APP_ID: process.env.META_APP_ID,
  META_APP_SECRET: process.env.META_APP_SECRET,
  META_TOKEN_ENCRYPTION_KEY: process.env.META_TOKEN_ENCRYPTION_KEY,
  META_OAUTH_REDIRECT_URI:
    process.env.META_OAUTH_REDIRECT_URI ||
    'http://localhost:5000/api/v1/social-accounts/meta/callback',
  META_API_VERSION: process.env.META_API_VERSION || 'v26.0',
  /** Facebook Login for Business configuration; replaces the permission list. */
  META_LOGIN_CONFIG_ID: process.env.META_LOGIN_CONFIG_ID || undefined,
};

export default env;
