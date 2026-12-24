// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, paginationQuerySchema, platformSchema, type Platform } from './common';

export const MAX_INSIGHTS_RANGE_DAYS = 90;

/**
 * Every post metric the app reads and shows. `name` is Meta's own name; checked against
 * Meta's documentation on 2026-12-24. See .agent/rea/R4_SPEC.md before changing it.
 */
export const POST_METRICS = {
  facebook: [
    { name: 'post_media_view', label: 'Views' },
    { name: 'post_total_media_view_unique', label: 'Viewers' },
    { name: 'post_clicks', label: 'Clicks' },
    { name: 'post_reactions_by_type_total', label: 'Reactions' },
  ],
  instagram: [
    { name: 'views', label: 'Views' },
    { name: 'viewers', label: 'Viewers' },
    { name: 'likes', label: 'Likes' },
    { name: 'comments', label: 'Comments' },
    { name: 'shares', label: 'Shares' },
    { name: 'saved', label: 'Saves' },
    { name: 'total_interactions', label: 'Interactions' },
  ],
} as const satisfies Record<Platform, ReadonlyArray<{ name: string; label: string }>>;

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

/** The newest reading of every post added up. Platforms count differently, so they stay apart. */
export const metricTotalSchema = z.object({
  platform: platformSchema,
  name: z.string(),
  value: z.number(),
  /** How many posts have a reading. */
  posts: z.number().int(),
  measuredAt: dateTimeSchema,
});
export type MetricTotal = z.infer<typeof metricTotalSchema>;

export const metricsSummaryQuerySchema = z.object({ platform: platformSchema.optional() });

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
  /** In the ad account's currency. */
  spend: z.number().nullable(),
  /** ISO 4217 code; null if Meta did not report it. */
  currency: z.string().nullable(),
  reach: z.number().nullable(),
});
export type CampaignInsights = z.infer<typeof campaignInsightsSchema>;
