// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import {
  authorizationUrlSchema,
  authResultSchema,
  connectMetaQuerySchema,
  dataOf,
  loginSchema,
  messageSchema,
  registerSchema,
  type EndpointContract,
} from './index';

export const mobileTokensSchema = z.object({
  accessToken: z.string(),
  /** Works once: every refresh returns its replacement. */
  refreshToken: z.string(),
});
export type MobileTokens = z.infer<typeof mobileTokensSchema>;

export const mobileAuthResultSchema = authResultSchema.extend({ refreshToken: z.string() });
export type MobileAuthResult = z.infer<typeof mobileAuthResultSchema>;

const refreshTokenBodySchema = z.object({
  refreshToken: z.string({ message: 'refreshToken is required.' }).min(1).max(256),
});

export const mobileConnectQuerySchema = connectMetaQuerySchema.extend({
  purpose: z.enum(['social', 'ads']).default('social'),
});

/** Endpoints only the mobile app uses. Everything else is shared with the web app. */
export const mobileEndpoints = {
  mobileRegister: { method: 'POST', path: '/mobile/auth/register', tag: 'Mobile', summary: 'Create a user and their workspace, with a renewable session', access: 'public', status: 201, body: registerSchema, response: dataOf(mobileAuthResultSchema) },
  mobileLogin: { method: 'POST', path: '/mobile/auth/login', tag: 'Mobile', summary: 'Sign in with a renewable session', access: 'public', status: 200, body: loginSchema, response: dataOf(mobileAuthResultSchema) },
  mobileRefresh: { method: 'POST', path: '/mobile/auth/refresh', tag: 'Mobile', summary: 'Exchange a refresh token for new tokens', access: 'public', status: 200, body: refreshTokenBodySchema, response: dataOf(mobileTokensSchema) },
  mobileLogout: { method: 'POST', path: '/mobile/auth/logout', tag: 'Mobile', summary: 'End this sign-in', access: 'public', status: 200, body: refreshTokenBodySchema, response: dataOf(messageSchema) },
  mobileConnectMeta: { method: 'GET', path: '/mobile/meta/connect', tag: 'Mobile', summary: 'Get a Meta authorization URL that returns to the app', access: 'workspace', status: 200, query: mobileConnectQuerySchema, response: dataOf(authorizationUrlSchema) },
} as const satisfies Record<string, EndpointContract>;
