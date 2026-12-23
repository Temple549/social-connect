// GENERATED from backend/src/contracts by `npm run contracts:sync`. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, paginationQuerySchema, platformSchema } from './common';

export const MAX_INSIGHTS_RANGE_DAYS = 90;

/** One reading of one metric. Later readings of the same metric replace, not add to, earlier ones. */
export const metricSchema = z.object({
  id: idSchema,
  workspace: idSchema,
  content: idSchema,
  publication: idSchema,
  platform: platformSchema,
  /** Metric name as reported by Meta. */
  name: z.string(),
  value: z.number(),
  period: z.string(),
  measuredAt: dateTimeSchema,
});
export type Metric = z.infer<typeof metricSchema>;

export const listMetricsQuerySchema = paginationQuerySchema.extend({
  platform: platformSchema.optional(),
  contentId: idSchema.optional(),
});

export const contentInsightsQuerySchema = z.object({ platform: platformSchema });

export const campaignSchema = z.object({
  id: idSchema,
  /** Meta's ID, for display only. */
  campaignId: z.string(),
  name: z.string(),
  status: z.string(),
  objective: z.string().nullable(),
  startTime: dateTimeSchema.nullable(),
  endTime: dateTimeSchema.nullable(),
  lastSyncedAt: dateTimeSchema.nullable(),
});
export type Campaign = z.infer<typeof campaignSchema>;

/** Our ad account ID (AdAccount.id), not Meta's act_... ID. */
const adAccountReferenceSchema = idSchema;

export const syncCampaignsSchema = z.object({ adAccountId: adAccountReferenceSchema });
export const syncCampaignsResultSchema = z.object({
  message: z.string(),
  syncedCount: z.number().int(),
});

export const listCampaignsQuerySchema = paginationQuerySchema.extend({
  adAccountId: adAccountReferenceSchema.optional(),
});

const dayOrDateTimeSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })], {
  message: 'Must be an ISO 8601 date.',
});

export const campaignInsightsQuerySchema = z
  .object({ dateStart: dayOrDateTimeSchema, dateStop: dayOrDateTimeSchema })
  .superRefine(({ dateStart, dateStop }, context) => {
    const range = Date.parse(dateStop) - Date.parse(dateStart);
    if (range < 0) {
      context.addIssue({
        code: 'custom',
        path: ['dateStop'],
        message: 'dateStop must not be before dateStart.',
      });
    } else if (range > MAX_INSIGHTS_RANGE_DAYS * 24 * 60 * 60 * 1000) {
      context.addIssue({
        code: 'custom',
        path: ['dateStop'],
        message: `Date range cannot exceed ${MAX_INSIGHTS_RANGE_DAYS} days.`,
      });
    }
  });

/** Null means Meta did not report the value; it is not zero. */
export const campaignInsightsSchema = z.object({
  campaignId: z.string(),
  dateStart: dateTimeSchema,
  dateStop: dateTimeSchema,
  impressions: z.number().nullable(),
  clicks: z.number().nullable(),
  spend: z.number().nullable(),
  reach: z.number().nullable(),
});
export type CampaignInsights = z.infer<typeof campaignInsightsSchema>;
