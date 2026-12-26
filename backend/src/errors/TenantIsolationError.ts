import { AppError } from './AppError';

/**
 * Tenant isolation violation error - indicates attempted cross-workspace access
 * This is a critical security error that should be logged and monitored
 */
export class TenantIsolationError extends AppError {
	constructor(message = 'Cross-workspace access denied.') {
		// Not operational - these should be logged as potential security issues
		super(message, 'TENANT_ISOLATION_VIOLATION', 403, false);
	}
}
