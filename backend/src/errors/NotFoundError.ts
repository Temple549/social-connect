import { AppError } from './AppError';

/**
 * Resource not found error
 */
export class NotFoundError extends AppError {
	constructor(message = 'Resource not found.', resourceType?: string) {
		super(
			message,
			'NOT_FOUND',
			404,
			true,
			resourceType ? { resourceType } : undefined
		);
	}
}
