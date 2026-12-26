import { AppError } from './AppError';

/**
 * Rate limit exceeded error
 */
export class RateLimitError extends AppError {
	constructor(message = 'Too many requests. Please try again later.', retryAfter?: number) {
		super(
			message,
			'RATE_LIMIT_EXCEEDED',
			429,
			true,
			retryAfter ? { retryAfter } : undefined
		);
	}
}
