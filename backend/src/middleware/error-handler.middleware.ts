import { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors';
import env from '../config/env';
import { log } from '../config/logger';

/**
 * Global error handler middleware
 * Converts all errors to standardized JSON responses
 */
export function errorHandler(
	error: unknown,
	req: Request,
	res: Response,
	_next: NextFunction
): void {
	// Structured error logging
	if (error instanceof AppError) {
		const logData = {
			errorCode: error.code,
			statusCode: error.status,
			isOperational: error.isOperational,
			url: req.originalUrl || req.url,
			method: req.method,
			userId: req.userId,
			workspaceId: req.workspaceId,
			...(error.data && { errorData: error.data }),
		};

		if (error.isOperational) {
			// Operational errors (expected errors like validation failures)
			log.warn(`Operational error: ${error.message}`, logData);
		} else {
			// Non-operational errors (security issues, programming errors)
			log.security(`Non-operational error: ${error.message}`, {
				...logData,
				stack: error.stack,
			});
		}
	} else {
		// Unknown/programming errors
		log.error('Unhandled error', {
			error: error instanceof Error ? error.message : String(error),
			stack: error instanceof Error ? error.stack : undefined,
			url: req.originalUrl || req.url,
			method: req.method,
			userId: req.userId,
			workspaceId: req.workspaceId,
		});
	}

	// Handle AppError instances
	if (error instanceof AppError) {
		res.status(error.status).json({
			error: {
				code: error.code,
				message: error.message,
				...(error.data && { data: error.data }),
			},
		});
		return;
	}

	// Handle unknown errors (programming errors)
	const statusCode = 500;
	const message =
		env.NODE_ENV === 'production'
			? 'Internal server error.'
			: error instanceof Error
				? error.message
				: 'Unknown error occurred.';

	res.status(statusCode).json({
		error: {
			code: 'INTERNAL_SERVER_ERROR',
			message,
		},
	});
}
