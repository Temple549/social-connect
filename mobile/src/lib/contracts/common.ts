// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';

export const idSchema = z.string().regex(/^[a-f0-9]{24}$/i, { message: 'Must be a valid ID.' });

/** ISO 8601 in UTC, for example 2026-12-23T09:30:00.000Z. */
export const dateTimeSchema = z.iso.datetime();

export const platformSchema = z.enum(['facebook', 'instagram']);
export type Platform = z.infer<typeof platformSchema>;

export const connectionStatusSchema = z.enum(['connected', 'disconnected', 'expired', 'error']);

export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});

export const paginationSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type Pagination = z.infer<typeof paginationSchema>;

/** Success envelope for a single value or a naturally small list. */
export function dataOf<T extends z.ZodType>(schema: T) {
  return z.object({ data: schema });
}

/** Success envelope for a list that can grow. */
export function pageOf<T extends z.ZodType>(schema: T) {
  return z.object({ data: z.array(schema), pagination: paginationSchema });
}

export const messageSchema = z.object({ message: z.string() });

export const errorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'AUTHENTICATION_ERROR',
  'AUTHORIZATION_ERROR',
  'TENANT_ISOLATION_VIOLATION',
  'NOT_FOUND',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMIT_EXCEEDED',
  'INTERNAL_SERVER_ERROR',
  'EXTERNAL_SERVICE_ERROR',
  'SERVICE_UNAVAILABLE',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    /** Field errors are in data.fields; rate limits set data.retryAfter (seconds). */
    data: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
