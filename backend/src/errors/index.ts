/**
 * Centralized error model for Social Connect
 * 
 * All errors thrown in the application should extend AppError.
 * This provides:
 * - Consistent error codes for client handling
 * - Proper HTTP status code mapping
 * - Structured error data
 * - Operational vs programming error distinction
 * - Security-safe error messages in production
 */

export { AppError } from './AppError';
export { ValidationError } from './ValidationError';
export { AuthenticationError } from './AuthenticationError';
export { AuthorizationError } from './AuthorizationError';
export { NotFoundError } from './NotFoundError';
export { ConflictError } from './ConflictError';
export { TenantIsolationError } from './TenantIsolationError';
export { ExternalServiceError } from './ExternalServiceError';
export { RateLimitError } from './RateLimitError';
