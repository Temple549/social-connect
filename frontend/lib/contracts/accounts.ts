// GENERATED from backend/src/contracts by `npm run contracts:sync`. Do not edit here.

import { z } from 'zod';
import { connectionStatusSchema, dateTimeSchema, idSchema, platformSchema } from './common';

export const socialAccountSchema = z.object({
  /** Our ID. Use this in requests. */
  id: idSchema,
  platform: platformSchema,
  /** Meta's ID, for display only. */
  platformAccountId: z.string(),
  accountName: z.string(),
  pageId: z.string(),
  status: connectionStatusSchema,
  /** Null when Meta did not report an expiry. It does not mean "never expires". */
  tokenExpiresAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type SocialAccount = z.infer<typeof socialAccountSchema>;

export const adAccountSchema = z.object({
  /** Our ID. Use this in requests. */
  id: idSchema,
  platform: z.literal('meta'),
  /** Meta's ID (act_...), for display only. */
  adAccountId: z.string(),
  accountName: z.string(),
  status: connectionStatusSchema,
  tokenExpiresAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type AdAccount = z.infer<typeof adAccountSchema>;

export const authorizationUrlSchema = z.object({ url: z.url() });

export const metaCallbackQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

/** Accounts found during OAuth that can now be selected. */
export const metaDiscoverySchema = z.object({
  message: z.string(),
  connectionId: idSchema,
  pages: z.array(
    z.object({
      pageId: z.string(),
      pageName: z.string(),
      instagramAccount: z
        .object({ id: z.string(), username: z.string().nullable(), name: z.string().nullable() })
        .nullable(),
    })
  ),
  adAccounts: z.array(z.object({ id: z.string(), name: z.string(), accountId: z.string() })),
});
export type MetaDiscovery = z.infer<typeof metaDiscoverySchema>;

export const selectAccountSchema = z.object({
  connectionId: idSchema,
  pageId: z.string().trim().min(1, { message: 'Page ID is required.' }),
  platform: platformSchema,
});

export const selectAdAccountSchema = z.object({
  connectionId: idSchema,
  /** Meta's ID, from the discovery response. */
  adAccountId: z.string().trim().min(1, { message: 'Ad account ID is required.' }),
});
