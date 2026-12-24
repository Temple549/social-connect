import { NextFunction, Request, Response } from 'express';
import { log } from '../config/logger';
import { redactUrl } from '../utils/redact-url';

/**
 * HTTP request logging middleware
 * Logs all incoming requests with method, URL, status, and duration
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
	const startTime = Date.now();
	const url = redactUrl(req.originalUrl || req.url);

	// Capture original response.json to log response status
	const originalJson = res.json.bind(res);
	res.json = function (body: unknown) {
		res.locals.responseBody = body; // Store for logging (be careful with sensitive data)
		return originalJson(body);
	};

	// Log when response finishes
	res.on('finish', () => {
		const duration = Date.now() - startTime;
		const logLevel = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'http';

		const logData: Record<string, any> = {
			method: req.method,
			url,
			statusCode: res.statusCode,
			duration: `${duration}ms`,
			userAgent: req.get('user-agent'),
			ip: req.ip || req.socket.remoteAddress,
			// Include authenticated context if available (from middleware)
			userId: req.userId,
			workspaceId: req.workspaceId,
		};

		// Log error responses with more detail
		if (res.statusCode >= 400 && res.locals.responseBody) {
			const errorBody = res.locals.responseBody as { error?: { code?: string; message?: string } };
			if (errorBody.error) {
				logData['errorCode'] = errorBody.error.code;
				logData['errorMessage'] = errorBody.error.message;
			}
		}

		log[logLevel](`${req.method} ${url} ${res.statusCode}`, logData);
	});

	next();
}
