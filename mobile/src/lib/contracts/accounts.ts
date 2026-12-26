// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { connectionStatusSchema, dateTimeSchema, idSchema, platformSchema } from './common';

export const capabilitiesSchema = z.object({
  publish: z.boolean(),
  comments: z.boolean(),
  insights: z.boolean(),
});
export type Capabilities = z.infer<typeof capabilitiesSchema>;

export const socialAccountSchema = z.object({
  /** Our ID. Use this in requests. */
  id: idSchema,
  platform: platformSchema,
  /** Meta's ID, for display only. */
  platformAccountId: z.string(),
  accountName: z.string(),
  pageId: z.string(),
  status: connectionStatusSchema,
  /** Null when the token has no end date. Meta can still end it early. */
  tokenExpiresAt: dateTimeSchema.nullable(),
  /** When Meta stops sharing data unless the person reconnects; null if not reported. */
  dataAccessExpiresAt: dateTimeSchema.nullable(),
  /** When Meta last confirmed the token; null if never checked. */
  lastCheckedAt: dateTimeSchema.nullable(),
  /** What the granted permissions and Page role allow; null until checked with Meta. */
  capabilities: capabilitiesSchema.nullable(),
  /** Permissions this account needs that were not granted. */
  missingPermissions: z.array(z.string()),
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
  /** ISO 4217 code; null if unknown. */
  currency: z.string().nullable(),
  status: connectionStatusSchema,
  tokenExpiresAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type AdAccount = z.infer<typeof adAccountSchema>;

export const authorizationUrlSchema = z.object({ url: z.url() });

export const connectMetaQuerySchema = z.object({
  /** Ask again for permissions the person declined before. */
  rerequest: z.literal('true').optional(),
});

/** What Facebook adds to the redirect URI. Other values are ignored. */
export const metaRedirectQuerySchema = z.object({
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

export const completeMetaConnectionSchema = z.object({
  code: z.string().min(1, { message: 'The authorization code is required.' }).max(4096),
  state: z.string().min(1, { message: 'The state is required.' }).max(4096),
});

/** Accounts found during OAuth that can now be selected. */
export const metaDiscoverySchema = z.object({
  message: z.string(),
  connectionId: idSchema,
  /** Requested permissions that were not granted. */
  missingPermissions: z.array(z.string()),
  pages: z.array(
    z.object({
      pageId: z.string(),
      pageName: z.string(),
      /** Whether the person's role on the Page allows creating posts. */
      canPublish: z.boolean(),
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
