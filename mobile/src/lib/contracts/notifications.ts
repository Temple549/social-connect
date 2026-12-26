// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, platformSchema } from './common';

/** Problems stay until they are solved. Published posts are news for this long. */
export const PUBLISHED_NEWS_DAYS = 30;
/** A coming end of access is announced this long before. */
export const ENDING_NOTICE_DAYS = 7;
/** The most lines of each group in one answer. */
export const MAX_NOTIFICATIONS = 50;

export const notificationSchema = z.object({
  /** The same for as long as the line says the same. */
  id: z.string(),
  kind: z.enum([
    'post_failed',
    /** Meta did not confirm the outcome, so the user has to look. */
    'post_unclear',
    'post_published',
    /** The connection stopped working. */
    'account_ended',
    'account_ending',
  ]),
  at: dateTimeSchema,
  /** Not shown to this user before. */
  isNew: z.boolean(),
  platforms: z.array(platformSchema).min(1),
  /** For accounts. */
  accountName: z.string().nullable(),
  /** For posts. */
  contentId: idSchema.nullable(),
  /** The start of the post's text. */
  caption: z.string().nullable(),
  /** Why a post failed. */
  reason: z.string().nullable(),
  /** When the access ends, for `account_ending`. */
  endsAt: dateTimeSchema.nullable(),
  /** How many posts wait for the account. */
  waitingPosts: z.number().int().nullable(),
});
export type Notification = z.infer<typeof notificationSchema>;

export const notificationsSchema = z.object({
  /** What the user has to do something about, the latest first. */
  needsYou: z.array(notificationSchema),
  /** Published posts, the latest first. */
  published: z.array(notificationSchema),
  newCount: z.number().int(),
  /** False if there were more than one answer can hold. */
  complete: z.boolean(),
});
export type Notifications = z.infer<typeof notificationsSchema>;

export const seenNotificationsSchema = z.object({
  /** `at` of the newest line that was shown. Anything later stays new. */
  upTo: z.iso.datetime({ offset: true, message: 'Must be an ISO 8601 timestamp with a time zone.' }),
});
export type SeenNotificationsInput = z.infer<typeof seenNotificationsSchema>;
