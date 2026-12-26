// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import {
  accountSchema,
  authorizationUrlSchema,
  authResultSchema,
  changePasswordSchema,
  connectMetaQuerySchema,
  dataOf,
  loginSchema,
  messageSchema,
  registerSchema,
  type EndpointContract,
} from './index';

/**
 * The login a browser keeps in a protected cookie, given to the app instead, which keeps it in
 * the phone's protected storage. It is the same kind of login and ends in the same ways.
 */
const loginTokenSchema = z
  .string({ message: 'loginToken is required.' })
  .regex(/^[a-f0-9]{64}$/, { message: 'loginToken is not valid.' });

export const mobileAuthResultSchema = authResultSchema.extend({ loginToken: loginTokenSchema });
export type MobileAuthResult = z.infer<typeof mobileAuthResultSchema>;

/** Says which login is asking, as the cookie does for a browser. */
const loginTokenBodySchema = z.object({ loginToken: loginTokenSchema });

export const mobileConnectQuerySchema = connectMetaQuerySchema.extend({
  purpose: z.enum(['social', 'ads']).default('social'),
});

/** What an app needs to know before anything else. */
export const appRequirementsSchema = z.object({
  /** Older apps no longer understand this server. */
  minimumVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  stores: z.object({ ios: z.url().nullable(), android: z.url().nullable() }),
});
export type AppRequirements = z.infer<typeof appRequirementsSchema>;

/** Endpoints only the mobile app uses. Everything else is shared with the web app. */
export const mobileEndpoints = {
  mobileApp: { method: 'GET', path: '/mobile/app', tag: 'Mobile', summary: 'The oldest app version that still works, and where to update', access: 'public', status: 200, response: dataOf(appRequirementsSchema) },
  mobileRegister: { method: 'POST', path: '/mobile/auth/register', tag: 'Mobile', summary: 'Create a user and their workspace, and sign the app in', access: 'public', status: 201, body: registerSchema, response: dataOf(mobileAuthResultSchema) },
  mobileLogin: { method: 'POST', path: '/mobile/auth/login', tag: 'Mobile', summary: 'Sign the app in', access: 'public', status: 200, body: loginSchema, response: dataOf(mobileAuthResultSchema) },
  mobileRenew: { method: 'POST', path: '/mobile/auth/renew', tag: 'Mobile', summary: 'Get a new access token, using the login of this app', access: 'public', status: 200, body: loginTokenBodySchema, response: dataOf(authResultSchema) },
  mobileLogout: { method: 'POST', path: '/mobile/auth/logout', tag: 'Mobile', summary: 'End the login of this app', access: 'public', status: 200, body: loginTokenBodySchema, response: dataOf(messageSchema) },
  mobileAccount: { method: 'POST', path: '/mobile/auth/account', tag: 'Mobile', summary: 'The signed-in user, whether their email is confirmed, and how many other logins there are', access: 'user', status: 200, body: loginTokenBodySchema, response: dataOf(accountSchema) },
  mobileChangePassword: { method: 'POST', path: '/mobile/auth/change-password', tag: 'Mobile', summary: 'Change the password with the current one; ends all other logins and replaces the one of this app', access: 'user', status: 200, body: changePasswordSchema.and(loginTokenBodySchema), response: dataOf(loginTokenBodySchema) },
  mobileSignOutOthers: { method: 'POST', path: '/mobile/auth/sign-out-others', tag: 'Mobile', summary: 'End all other logins and replace the one of this app', access: 'user', status: 200, body: loginTokenBodySchema, response: dataOf(loginTokenBodySchema) },
  mobileConnectMeta: { method: 'GET', path: '/mobile/meta/connect', tag: 'Mobile', summary: 'Get a Meta authorization URL that returns to the app', access: 'workspace', status: 200, query: mobileConnectQuerySchema, response: dataOf(authorizationUrlSchema) },
} as const satisfies Record<string, EndpointContract>;
