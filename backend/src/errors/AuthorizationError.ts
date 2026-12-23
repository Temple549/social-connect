import { AppError } from './AppError';

/**
 * Authorization error - used when user lacks permission for a resource
 */
export class AuthorizationError extends AppError {
	constructor(message = 'You do not have permission to access this resource.') {
		super(message, 'AUTHORIZATION_ERROR', 403, true);
	}
}
