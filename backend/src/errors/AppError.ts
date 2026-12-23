/**
 * Base application error class with standardized error codes and HTTP status mapping.
 * All custom errors should extend this class.
 */
export class AppError extends Error {
	/**
	 * Machine-readable error code for client-side handling and logging
	 */
	public readonly code: string;

	/**
	 * HTTP status code
	 */
	public readonly status: number;

	/**
	 * Whether this error should be exposed to clients
	 */
	public readonly isOperational: boolean;

	/**
	 * Additional structured data to include in error response
	 */
	public readonly data?: Record<string, unknown>;

	constructor(
		message: string,
		code: string,
		status: number,
		isOperational = true,
		data?: Record<string, unknown>
	) {
		super(message);
		Object.setPrototypeOf(this, new.target.prototype);

		this.code = code;
		this.status = status;
		this.isOperational = isOperational;
		this.data = data;

		Error.captureStackTrace(this, this.constructor);
	}
}
