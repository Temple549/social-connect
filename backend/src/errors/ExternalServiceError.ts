import { AppError } from './AppError';

/**
 * External service error - used when third-party API calls fail
 * Never exposes raw provider errors to clients
 */
export class ExternalServiceError extends AppError {
	constructor(
		message = 'External service temporarily unavailable.',
		provider?: string
	) {
		super(
			message,
			'EXTERNAL_SERVICE_ERROR',
			502,
			true,
			provider ? { provider } : undefined
		);
	}
}
