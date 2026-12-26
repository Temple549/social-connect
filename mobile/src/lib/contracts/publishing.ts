// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, paginationQuerySchema, platformSchema } from './common';
import { videoFactsSchema } from './mp4';
import { VIDEO_UPLOAD } from './post-checks';

export const MAX_CAPTION_LENGTH = 2200;

/** A post's status summarises its publications; see .agent/PUBLISHING.md. */
export const contentStatusSchema = z.enum([
  'draft',
  'scheduled',
  'queued',
  'publishing',
  'published',
  'failed',
  'needs_review',
]);
export type ContentStatus = z.infer<typeof contentStatusSchema>;

export const publicationStatusSchema = z.enum([
  /** Waiting for its scheduled time. */
  'pending',
  /** Due now, or waiting for an automatic retry (see nextAttemptAt). */
  'queued',
  'publishing',
  'published',
  'failed',
  /** Meta did not confirm the outcome. It is never sent again until the user decides. */
  'needs_review',
]);
export type PublicationStatus = z.infer<typeof publicationStatusSchema>;

/** First match wins: what still needs attention outranks what is finished. */
const CONTENT_PRIORITY: ReadonlyArray<readonly [PublicationStatus, ContentStatus]> = [
  ['publishing', 'publishing'],
  ['needs_review', 'needs_review'],
  ['queued', 'queued'],
  ['pending', 'scheduled'],
  ['failed', 'failed'],
  ['published', 'published'],
];

/** A post's status follows from its publications; with none it is a draft. */
export function contentStatusFrom(statuses: readonly PublicationStatus[]): ContentStatus {
  return CONTENT_PRIORITY.find(([status]) => statuses.includes(status))?.[1] ?? 'draft';
}

export const contentSchema = z.object({
  id: idSchema,
  workspace: idSchema,
  createdBy: idSchema,
  caption: z.string().nullable(),
  status: contentStatusSchema,
  scheduledAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type Content = z.infer<typeof contentSchema>;

const captionSchema = z
  .string({ message: 'Caption must be a string.' })
  .trim()
  .max(MAX_CAPTION_LENGTH, {
    message: `Caption must not exceed ${MAX_CAPTION_LENGTH} characters.`,
  });

export const createContentSchema = z.object({ caption: captionSchema.optional() });
export type CreateContentInput = z.infer<typeof createContentSchema>;

/** An empty caption clears it; leaving it out changes nothing. */
export const updateContentSchema = z.object({ caption: captionSchema.optional() });
export type UpdateContentInput = z.infer<typeof updateContentSchema>;

export const listContentQuerySchema = paginationQuerySchema.extend({
  status: contentStatusSchema.optional(),
});

export const scheduleTargetSchema = z
  .object({
    platform: platformSchema,
    socialAccountId: idSchema,
    /** Show the video as a Reel on Facebook. Instagram shows every video as one. */
    asReel: z.boolean().optional(),
  })
  .refine(({ platform, asReel }) => !asReel || platform === 'facebook', {
    path: ['asReel'],
    message: 'Only Facebook offers a choice between a video and a Reel.',
  });
export type ScheduleTarget = z.infer<typeof scheduleTargetSchema>;

export const scheduleContentSchema = z.object({
  /** "now" publishes as soon as possible. Otherwise a future time with a UTC offset. */
  scheduledAt: z.union([z.literal('now'), z.iso.datetime({ offset: true })], {
    message: 'scheduledAt must be "now" or an ISO 8601 timestamp with a time zone.',
  }),
  targets: z
    .array(scheduleTargetSchema)
    .min(1, { message: 'At least one publication target is required.' })
    .max(2, { message: 'At most two publication targets are allowed.' }),
});
export type ScheduleContentInput = z.infer<typeof scheduleContentSchema>;

export const publicationSchema = z.object({
  id: idSchema,
  workspace: idSchema,
  content: idSchema,
  socialAccount: idSchema,
  platform: platformSchema,
  /** Whether it goes to Facebook as a Reel. */
  asReel: z.boolean(),
  status: publicationStatusSchema,
  attempts: z.number().int(),
  platformPostId: z.string().nullable(),
  /** Link to the public post; null until it is known. */
  platformUrl: z.string().nullable(),
  publishedAt: dateTimeSchema.nullable(),
  lastAttemptAt: dateTimeSchema.nullable(),
  /** Set only when another automatic attempt is planned. */
  nextAttemptAt: dateTimeSchema.nullable(),
  error: z.object({ message: z.string(), code: z.string().nullable() }).nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type Publication = z.infer<typeof publicationSchema>;

/** The user's answer after looking at the Page or profile. */
export const resolvePublicationSchema = z.object({
  outcome: z.enum(['published', 'not_published'], {
    message: 'outcome must be "published" or "not_published".',
  }),
});

/** A JPEG made from the image so that it fits Instagram. The original stays as it is. */
export const instagramCopySchema = z.object({
  url: z.string(),
  width: z.number(),
  height: z.number(),
  size: z.number(),
});

export const mediaSchema = z.object({
  id: idSchema,
  workspace: idSchema,
  content: idSchema,
  uploadedBy: idSchema,
  type: z.enum(['image', 'video']),
  url: z.string(),
  publicId: z.string(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.number(),
  /** In pixels, as people see the image; null if unknown. */
  width: z.number().nullable(),
  height: z.number().nullable(),
  /** Used for Instagram instead of the original, if there is one. */
  instagram: instagramCopySchema.nullable(),
  /** What the server read from a video itself; null for images. */
  video: videoFactsSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type Media = z.infer<typeof mediaSchema>;

export const startVideoUploadSchema = z.object({
  fileName: z.string().trim().min(1, { message: 'A file name is required.' }).max(255, { message: 'The file name is too long.' }),
  mimeType: z.enum(VIDEO_UPLOAD.types, { message: 'Only MP4 and MOV videos can be uploaded.' }),
  size: z
    .number()
    .int()
    .positive()
    .max(VIDEO_UPLOAD.maxBytes, { message: `Videos can be at most ${VIDEO_UPLOAD.maxBytes / 1024 / 1024} MB.` }),
});
export type StartVideoUploadInput = z.infer<typeof startVideoUploadSchema>;

/** Permission to send one video straight to Cloudinary. It does not pass through this server. */
export const videoUploadSchema = z.object({
  uploadId: idSchema,
  url: z.url(),
  /** To be sent as form fields, unchanged, together with `file`. */
  fields: z.record(z.string(), z.string()),
  /** After this the permission is void and what arrived is deleted. */
  expiresAt: dateTimeSchema,
});
export type VideoUpload = z.infer<typeof videoUploadSchema>;
