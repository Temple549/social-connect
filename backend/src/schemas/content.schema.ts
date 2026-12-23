import { z } from 'zod';
import { Types } from 'mongoose';

/**
 * Helper to validate MongoDB ObjectId
 */
const objectIdSchema = z
	.string()
	.refine((val) => Types.ObjectId.isValid(val), {
		message: 'Invalid ObjectId format.',
	});

/**
 * Content status enum
 */
const contentStatusSchema = z.enum(['draft', 'scheduled', 'published', 'failed'], {
	message: 'Status must be draft, scheduled, published, or failed.',
});

/**
 * Create content request schema
 */
export const createContentSchema = z.object({
	caption: z
		.string()
		.trim()
		.max(2200, { message: 'Caption must not exceed 2200 characters.' })
		.optional(),
	scheduledFor: z
		.string()
		.datetime({ message: 'Invalid ISO 8601 datetime format.' })
		.optional()
		.refine(
			(val) => {
				if (!val) return true;
				const scheduledDate = new Date(val);
				return scheduledDate > new Date();
			},
			{ message: 'Scheduled time must be in the future.' }
		),
	targetAccountIds: z
		.array(objectIdSchema, {
			message: 'Target account IDs are required when scheduling.',
		})
		.min(1, { message: 'At least one target account is required when scheduling.' })
		.optional(),
});

export type CreateContentInput = z.infer<typeof createContentSchema>;

/**
 * Update content request schema
 */
export const updateContentSchema = z.object({
	caption: z
		.string()
		.trim()
		.max(2200, { message: 'Caption must not exceed 2200 characters.' })
		.optional(),
	scheduledFor: z
		.string()
		.datetime({ message: 'Invalid ISO 8601 datetime format.' })
		.optional()
		.refine(
			(val) => {
				if (!val) return true;
				const scheduledDate = new Date(val);
				return scheduledDate > new Date();
			},
			{ message: 'Scheduled time must be in the future.' }
		),
	targetAccountIds: z.array(objectIdSchema).min(1).optional(),
	status: contentStatusSchema.optional(),
});

export type UpdateContentInput = z.infer<typeof updateContentSchema>;

/**
 * Content ID param schema
 */
export const contentIdParamSchema = z.object({
	id: objectIdSchema,
});

export type ContentIdParam = z.infer<typeof contentIdParamSchema>;

/**
 * Media ID param schema
 */
export const mediaIdParamSchema = z.object({
	contentId: objectIdSchema,
	mediaId: objectIdSchema,
});

export type MediaIdParam = z.infer<typeof mediaIdParamSchema>;
