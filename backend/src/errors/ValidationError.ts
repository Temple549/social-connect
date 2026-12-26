import { AppError } from './AppError';

/**
 * Input validation error - used when request data fails validation
 */
export class ValidationError extends AppError {
	constructor(message: string, data?: Record<string, unknown>) {
		super(message, 'VALIDATION_ERROR', 400, true, data);
	}
}
