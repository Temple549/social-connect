import { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import type { ErrorCode, ErrorResponse } from '../contracts';
import env from '../config/env';
import { log } from '../config/logger';
import { AppError } from '../errors';
import { redactUrl } from '../utils/redact-url';

const CODE_BY_STATUS: Record<number, ErrorCode> = {
	400: 'VALIDATION_ERROR',
	401: 'AUTHENTICATION_ERROR',
	403: 'AUTHORIZATION_ERROR',
	404: 'NOT_FOUND',
	409: 'CONFLICT',
	410: 'NOT_FOUND',
	413: 'PAYLOAD_TOO_LARGE',
	429: 'RATE_LIMIT_EXCEEDED',
	502: 'EXTERNAL_SERVICE_ERROR',
	503: 'SERVICE_UNAVAILABLE',
};

/**
 * Turn known non-AppError errors into AppErrors.
 * Returns undefined for anything unexpected, which becomes a 500.
 */
function toAppError(error: unknown): AppError | undefined {
	if (error instanceof AppError) {
		return error;
	}
	if (!(error instanceof Error)) {
		return undefined;
	}

	if (error instanceof MulterError) {
		return error.code === 'LIMIT_FILE_SIZE'
			? new AppError('The file is larger than 10 MB.', 'PAYLOAD_TOO_LARGE', 413)
			: new AppError('The upload is not valid.', 'VALIDATION_ERROR', 400);
	}

	const { status, type, errors } = error as Error & {
		status?: unknown;
		type?: unknown;
		errors?: Record<string, { message?: string }>;
	};

	// Express body parser
	if (type === 'entity.too.large') {
		return new AppError('The request body is too large.', 'PAYLOAD_TOO_LARGE', 413);
	}
	if (typeof type === 'string' && (type.startsWith('entity.') || type.startsWith('encoding.'))) {
		return new AppError('The request body is not valid.', 'VALIDATION_ERROR', 400);
	}

	// Mongoose document validation
	if (error.name === 'ValidationError' && errors) {
		const fields = Object.fromEntries(
			Object.entries(errors).map(([field, issue]) => [field, issue.message ?? 'Invalid value.'])
		);
		return new AppError('Validation failed.', 'VALIDATION_ERROR', 400, true, { fields });
	}

	// Errors our services create with an HTTP status and a message written for users
	if (typeof status === 'number' && CODE_BY_STATUS[status]) {
		return new AppError(error.message, CODE_BY_STATUS[status], status);
	}

	return undefined;
}

/**
 * Global error handler. Every error leaves the API as
 * { error: { code, message, data? } }.
 */
export function errorHandler(
	error: unknown,
	req: Request,
	res: Response,
	_next: NextFunction
): void {
	const context = {
		url: redactUrl(req.originalUrl || req.url),
		method: req.method,
		userId: req.userId,
		workspaceId: req.workspaceId,
	};
	const appError = toAppError(error);

	if (!appError) {
		log.error('Unhandled error', {
			error: error instanceof Error ? error.message : String(error),
			stack: error instanceof Error ? error.stack : undefined,
			...context,
		});
		const message =
			env.NODE_ENV === 'production'
				? 'Internal server error.'
				: error instanceof Error
					? error.message
					: 'Unknown error occurred.';
		const body: ErrorResponse = { error: { code: 'INTERNAL_SERVER_ERROR', message } };
		res.status(500).json(body);
		return;
	}

	const logData = {
		errorCode: appError.code,
		statusCode: appError.status,
		isOperational: appError.isOperational,
		...context,
		...(appError.data && { errorData: appError.data }),
	};
	if (appError.isOperational) {
		log.warn(`Operational error: ${appError.message}`, logData);
	} else {
		log.security(`Non-operational error: ${appError.message}`, { ...logData, stack: appError.stack });
	}

	const retryAfter = appError.data?.retryAfter;
	if (appError.status === 429 && typeof retryAfter === 'number') {
		res.set('Retry-After', String(retryAfter));
	}
	res.status(appError.status).json({
		error: {
			code: appError.code,
			message: appError.message,
			...(appError.data && { data: appError.data }),
		},
	});
}
