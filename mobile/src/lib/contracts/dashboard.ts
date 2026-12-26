// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, platformSchema, type Platform } from './common';

/** The most lines of each part of the home page. */
export const DASHBOARD_LIMITS = { comingUp: 5, latestPosts: 5, comments: 4, drafts: 3 } as const;

/** Comments of older posts are no longer read, so nobody would notice that one was answered. */
export const OPEN_COMMENT_DAYS = 30;

/** The numbers shown next to a post, from POST_METRICS. Platforms count differently, so they are never added up. */
export const DASHBOARD_METRICS = {
  facebook: ['post_media_view', 'post_reactions_by_type_total'],
  instagram: ['views', 'likes'],
} as const satisfies Record<Platform, readonly string[]>;

/** The start of the post's text; null if it has none. */
const captionSchema = z.string().nullable();

export const comingPostSchema = z.object({
  id: idSchema,
  caption: captionSchema,
  dueAt: dateTimeSchema,
  /** Where it still waits to be published. */
  platforms: z.array(platformSchema).min(1),
});
export type ComingPost = z.infer<typeof comingPostSchema>;

export const latestPostSchema = z.object({
  id: idSchema,
  caption: captionSchema,
  publications: z
    .array(
      z.object({
        platform: platformSchema,
        publishedAt: dateTimeSchema.nullable(),
        /** Meta's newest total of each metric. One that Meta did not report is missing here, not zero. */
        readings: z.array(z.object({ name: z.string(), value: z.number() })),
      })
    )
    .min(1),
});
export type LatestPost = z.infer<typeof latestPostSchema>;

export const openCommentSchema = z.object({
  id: idSchema,
  contentId: idSchema,
  platform: platformSchema,
  /** Null when Meta does not share the author. */
  authorName: z.string().nullable(),
  /** The start of the comment. Empty when it has no text, such as a sticker or photo. */
  message: z.string(),
  postedAt: dateTimeSchema.nullable(),
  /** Of the post it belongs to. */
  caption: captionSchema,
});
export type OpenComment = z.infer<typeof openCommentSchema>;

export const draftSchema = z.object({ id: idSchema, caption: captionSchema, updatedAt: dateTimeSchema });
export type Draft = z.infer<typeof draftSchema>;

export const dashboardSchema = z.object({
  /** Posts that wait for their time, the earliest first. */
  comingUp: z.array(comingPostSchema),
  /** Published posts, the latest first. */
  latestPosts: z.array(latestPostSchema),
  /** Comments by others that nobody answered, the latest first. */
  comments: z.array(openCommentSchema),
  moreComments: z.boolean(),
  /** The last changed first. */
  drafts: z.array(draftSchema),
  /** False until the first post is created. */
  hasPosts: z.boolean(),
});
export type Dashboard = z.infer<typeof dashboardSchema>;
