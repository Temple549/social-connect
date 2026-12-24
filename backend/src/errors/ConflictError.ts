import { AppError } from './AppError';

/**
 * Conflict error - used when a resource already exists or state conflict occurs
 */
export class ConflictError extends AppError {
	constructor(message: string, data?: Record<string, unknown>) {
		super(message, 'CONFLICT', 409, true, data);
	}
}
