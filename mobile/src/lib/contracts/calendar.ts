// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, platformSchema } from './common';
import { contentStatusSchema, publicationStatusSchema } from './publishing';

export const MAX_CALENDAR_DAYS = 45;
/** The most posts in one answer. */
export const MAX_CALENDAR_POSTS = 500;
/** Longer captions are cut; the calendar shows only their start. */
export const CALENDAR_CAPTION_LENGTH = 140;

const momentSchema = z.iso.datetime({ offset: true, message: 'Must be an ISO 8601 timestamp with a time zone.' });

export const calendarQuerySchema = z
  .object({ from: momentSchema, to: momentSchema })
  .superRefine(({ from, to }, context) => {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    if (days > 0 && days <= MAX_CALENDAR_DAYS) return;
    context.addIssue({
      code: 'custom',
      path: ['to'],
      message: days > 0 ? `At most ${MAX_CALENDAR_DAYS} days can be shown.` : 'to must be after from.',
    });
  });

export const calendarPublicationSchema = z.object({
  id: idSchema,
  platform: platformSchema,
  /** Null if the account no longer exists here. */
  accountName: z.string().nullable(),
  status: publicationStatusSchema,
  /** When it goes out or went out. An automatic retry moves it by some minutes. */
  dueAt: dateTimeSchema,
});
export type CalendarPublication = z.infer<typeof calendarPublicationSchema>;

export const calendarPostSchema = z.object({
  id: idSchema,
  caption: z.string().nullable(),
  status: contentStatusSchema,
  /** Only those due in the requested range, the earliest first. */
  publications: z.array(calendarPublicationSchema).min(1),
});
export type CalendarPost = z.infer<typeof calendarPostSchema>;

export const calendarSchema = z.object({
  posts: z.array(calendarPostSchema),
  /** False if there were more posts than one answer can hold. */
  complete: z.boolean(),
});
export type Calendar = z.infer<typeof calendarSchema>;

export const moveContentSchema = z.object({
  scheduledAt: momentSchema,
  /** The time the user was looking at. If it is no longer true, nothing is changed. */
  expectedAt: momentSchema,
});
export type MoveContentInput = z.infer<typeof moveContentSchema>;
