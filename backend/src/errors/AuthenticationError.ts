import { AppError } from './AppError';

/**
 * Authentication error - used when credentials are invalid or missing
 */
export class AuthenticationError extends AppError {
	constructor(message = 'Authentication failed.') {
		super(message, 'AUTHENTICATION_ERROR', 401, true);
	}
}
