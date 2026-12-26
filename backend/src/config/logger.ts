import winston from 'winston';
import env from './env';

/**
 * Log levels (ordered by priority):
 * - error: Error events that might still allow the app to continue
 * - warn: Warning messages
 * - info: Informational messages (default production level)
 * - http: HTTP request logs
 * - debug: Detailed debug information (development only)
 */

const logLevels = {
	error: 0,
	warn: 1,
	info: 2,
	http: 3,
	debug: 4,
};

/**
 * Log format for production - structured JSON
 */
const productionFormat = winston.format.combine(
	winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
	winston.format.errors({ stack: true }),
	winston.format.json()
);

/**
 * Log format for development - human-readable with colors
 */
const developmentFormat = winston.format.combine(
	winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
	winston.format.errors({ stack: true }),
	winston.format.colorize(),
	winston.format.printf((info) => {
		const { timestamp, level, message, ...meta } = info;
		const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
		return `${timestamp} [${level}]: ${message} ${metaStr}`;
	})
);

/**
 * Create logger instance
 */
const logger = winston.createLogger({
	level: env.NODE_ENV === 'production' ? 'info' : 'debug',
	levels: logLevels,
	format: env.NODE_ENV === 'production' ? productionFormat : developmentFormat,
	transports: [
		// Console output
		new winston.transports.Console({
			stderrLevels: ['error'],
		}),
	],
	// Don't exit on uncaught exceptions (let error handler deal with it)
	exitOnError: false,
});

/**
 * Sanitize log metadata to remove sensitive fields
 */
function sanitizeMetadata(meta: Record<string, unknown>): Record<string, unknown> {
	const sanitized = { ...meta };
	const sensitiveFields = [
		'password',
		'token',
		'accesstoken',
		'refreshtoken',
		'secret',
		'apikey',
		'authorization',
		'cookie',
		'metatokenencryptionkey',
		'jwtaccesssecret',
		'cloudinaryapisecret',
		'metaappsecret',
	];

	// Recursively sanitize nested objects
	for (const key in sanitized) {
		// Remove underscores and convert to lowercase for comparison
		const normalizedKey = key.toLowerCase().replace(/_/g, '');
		
		// Remove sensitive fields
		if (sensitiveFields.some((field) => normalizedKey.includes(field))) {
			sanitized[key] = '[REDACTED]';
			continue;
		}

		// Recursively sanitize nested objects
		if (typeof sanitized[key] === 'object' && sanitized[key] !== null && !Array.isArray(sanitized[key])) {
			sanitized[key] = sanitizeMetadata(sanitized[key] as Record<string, unknown>);
		}
	}

	return sanitized;
}

type ErrorListener = (message: string, meta?: Record<string, unknown>) => void;
const errorListeners = new Set<ErrorListener>();

/** Hear about every error that is logged, without its sensitive fields. Returns how to stop. */
export function onLoggedError(listener: ErrorListener): () => void {
	errorListeners.add(listener);
	return () => errorListeners.delete(listener);
}

/**
 * Logger wrapper with automatic metadata sanitization
 */
export const log = {
	error(message: string, meta?: Record<string, unknown>) {
		const safe = meta ? sanitizeMetadata(meta) : undefined;
		logger.error(message, safe);
		for (const listener of errorListeners) listener(message, safe);
	},

	warn(message: string, meta?: Record<string, unknown>) {
		logger.warn(message, meta ? sanitizeMetadata(meta) : undefined);
	},

	info(message: string, meta?: Record<string, unknown>) {
		logger.info(message, meta ? sanitizeMetadata(meta) : undefined);
	},

	http(message: string, meta?: Record<string, unknown>) {
		logger.http(message, meta ? sanitizeMetadata(meta) : undefined);
	},

	debug(message: string, meta?: Record<string, unknown>) {
		logger.debug(message, meta ? sanitizeMetadata(meta) : undefined);
	},

	/**
	 * Log security-sensitive events (tenant isolation violations, auth failures, etc.)
	 */
	security(message: string, meta?: Record<string, unknown>) {
		logger.warn(`[SECURITY] ${message}`, meta ? sanitizeMetadata(meta) : undefined);
	},
};

export default logger;
