// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { dateTimeSchema, idSchema, paginationQuerySchema, platformSchema } from './common';

export const MAX_REPLY_LENGTH = 2000;

/** A reply, or a comment without its replies. */
export const commentReplySchema = z.object({
  id: idSchema,
  workspace: idSchema,
  content: idSchema,
  publication: idSchema,
  socialAccount: idSchema,
  platform: platformSchema,
  platformCommentId: z.string(),
  parentComment: idSchema.nullable(),
  /** Null when Meta does not share the author. */
  authorName: z.string().nullable(),
  /** Empty when the comment has no text, such as a sticker or photo. */
  message: z.string(),
  canReply: z.boolean(),
  /** When the comment was posted on the platform; null if not reported. */
  postedAt: dateTimeSchema.nullable(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});
export type CommentReply = z.infer<typeof commentReplySchema>;

export const commentSchema = commentReplySchema.extend({ replies: z.array(commentReplySchema) });
export type Comment = z.infer<typeof commentSchema>;

export const listCommentsQuerySchema = paginationQuerySchema.extend({ platform: platformSchema });

export const replyToCommentSchema = z.object({
  message: z
    .string({ message: 'Reply message is required.' })
    .trim()
    .min(1, { message: 'Reply message is required.' })
    .max(MAX_REPLY_LENGTH, {
      message: `Reply message must not exceed ${MAX_REPLY_LENGTH} characters.`,
    }),
});
