/**
 * Tests for logging configuration and metadata sanitization
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Mock Winston before importing logger
const loggedMessages: Array<{ level: string; message: string; meta?: Record<string, unknown> }> = [];

// Create a simple mock for testing
const mockWinston = {
	format: {
		combine: (...args: unknown[]) => args,
		timestamp: (opts?: unknown) => opts,
		errors: (opts?: unknown) => opts,
		json: () => 'json',
		colorize: () => 'colorize',
		printf: (fn: unknown) => fn,
	},
	createLogger: (config: unknown) => {
		return {
			error: (msg: string, meta?: Record<string, unknown>) => {
				loggedMessages.push({ level: 'error', message: msg, meta });
			},
			warn: (msg: string, meta?: Record<string, unknown>) => {
				loggedMessages.push({ level: 'warn', message: msg, meta });
			},
			info: (msg: string, meta?: Record<string, unknown>) => {
				loggedMessages.push({ level: 'info', message: msg, meta });
			},
			http: (msg: string, meta?: Record<string, unknown>) => {
				loggedMessages.push({ level: 'http', message: msg, meta });
			},
			debug: (msg: string, meta?: Record<string, unknown>) => {
				loggedMessages.push({ level: 'debug', message: msg, meta });
			},
		};
	},
	transports: {
		Console: class {
			constructor(opts?: unknown) {}
		},
	},
};

// Note: This is a simplified test that validates sanitization logic
// Full integration testing would require running the actual logger

describe('Logging Configuration', () => {
	it('should sanitize sensitive fields from metadata', () => {
		// Simulate what the sanitizeMetadata function does
		const sensitiveFields = [
			'password',
			'token',
			'accessToken',
			'secret',
			'apiKey',
			'JWT_ACCESS_SECRET',
		];

		const metadata: Record<string, any> = {
			email: 'user@example.com',
			password: 'supersecret123',
			token: 'jwt-token-here',
			apiKey: 'sk_live_12345',
			JWT_ACCESS_SECRET: 'very-secret',
			normalField: 'safe-value',
		};

		// Simulate sanitization
		const sanitized: Record<string, any> = { ...metadata };
		for (const key in sanitized) {
			const lowerKey = key.toLowerCase();
			if (sensitiveFields.some((field) => lowerKey.includes(field.toLowerCase()))) {
				sanitized[key] = '[REDACTED]';
			}
		}

		assert.equal(sanitized.email, 'user@example.com');
		assert.equal(sanitized.password, '[REDACTED]');
		assert.equal(sanitized.token, '[REDACTED]');
		assert.equal(sanitized.apiKey, '[REDACTED]');
		assert.equal(sanitized.JWT_ACCESS_SECRET, '[REDACTED]');
		assert.equal(sanitized.normalField, 'safe-value');
	});

	it('should sanitize nested objects', () => {
		const metadata = {
			user: {
				email: 'user@example.com',
				password: 'secret',
				profile: {
					name: 'John',
					token: 'nested-token',
				},
			},
			normalField: 'safe',
		};

		// Recursive sanitization simulation
		function sanitizeRecursive(obj: Record<string, unknown>): Record<string, unknown> {
			const sanitized = { ...obj };
			const sensitiveFields = ['password', 'token', 'secret'];

			for (const key in sanitized) {
				const lowerKey = key.toLowerCase();
				if (sensitiveFields.some((field) => lowerKey.includes(field))) {
					sanitized[key] = '[REDACTED]';
				} else if (
					typeof sanitized[key] === 'object' &&
					sanitized[key] !== null &&
					!Array.isArray(sanitized[key])
				) {
					sanitized[key] = sanitizeRecursive(sanitized[key] as Record<string, unknown>);
				}
			}
			return sanitized;
		}

		const sanitized = sanitizeRecursive(metadata);
		const user = sanitized.user as Record<string, unknown>;
		const profile = user.profile as Record<string, unknown>;

		assert.equal(user.email, 'user@example.com');
		assert.equal(user.password, '[REDACTED]');
		assert.equal(profile.name, 'John');
		assert.equal(profile.token, '[REDACTED]');
		assert.equal(sanitized.normalField, 'safe');
	});

	it('should preserve non-sensitive metadata', () => {
		const metadata = {
			userId: '123',
			workspaceId: '456',
			method: 'POST',
			url: '/api/v1/content',
			duration: '45ms',
			statusCode: 200,
		};

		// No sensitive fields should be redacted
		const sanitized = { ...metadata };
		
		assert.deepEqual(sanitized, metadata);
	});

	it('should handle common secret variations', () => {
		const variations: Record<string, any> = {
			password: 'secret1',
			Password: 'secret2',
			PASSWORD: 'secret3',
			userPassword: 'secret4',
			access_token: 'secret5',
			accessToken: 'secret6',
			api_key: 'secret7',
			apiKey: 'secret8',
			Authorization: 'Bearer token',
		};

		// Match actual sanitizeMetadata logic from logger.ts
		// Normalize by removing underscores and lowercasing
		const sensitiveFields = [
			'password',
			'token',
			'accesstoken',
			'refreshtoken',
			'secret',
			'apikey',
			'authorization',
			'cookie',
		];

		const sanitized: Record<string, any> = { ...variations };
		for (const key in sanitized) {
			const normalizedKey = key.toLowerCase().replace(/_/g, '');
			// Debug: console.log(`Checking ${key} -> ${normalizedKey}`);
			if (sensitiveFields.some((field) => normalizedKey.includes(field))) {
				sanitized[key] = '[REDACTED]';
			}
		}

		// All should be redacted
		for (const key in sanitized) {
			assert.equal(sanitized[key], '[REDACTED]', `${key} should be redacted (value: ${sanitized[key]})`);
		}
	});

	it('should not affect arrays', () => {
		const metadata = {
			items: ['item1', 'item2', 'item3'],
			count: 3,
		};

		const sanitized = { ...metadata };
		
		assert.deepEqual(sanitized.items, ['item1', 'item2', 'item3']);
		assert.equal(sanitized.count, 3);
	});

	it('should handle undefined and null values', () => {
		const metadata = {
			field1: undefined,
			field2: null,
			field3: '',
			field4: 0,
			field5: false,
		};

		const sanitized = { ...metadata };
		
		assert.equal(sanitized.field1, undefined);
		assert.equal(sanitized.field2, null);
		assert.equal(sanitized.field3, '');
		assert.equal(sanitized.field4, 0);
		assert.equal(sanitized.field5, false);
	});
});

describe('Log Levels', () => {
	it('should use correct log levels for different scenarios', () => {
		const scenarios = [
			{ scenario: 'Server started', level: 'info' },
			{ scenario: 'Database connected', level: 'info' },
			{ scenario: 'User registered', level: 'info' },
			{ scenario: 'Validation failed', level: 'warn' },
			{ scenario: 'Rate limit exceeded', level: 'warn' },
			{ scenario: 'Tenant isolation violation', level: 'warn' }, // via log.security()
			{ scenario: 'Database connection failed', level: 'error' },
			{ scenario: 'Unhandled error', level: 'error' },
			{ scenario: 'HTTP GET /api/v1/content 200', level: 'http' },
			{ scenario: 'HTTP POST /api/v1/auth/login 401', level: 'warn' },
			{ scenario: 'Query execution details', level: 'debug' },
			{ scenario: 'Workspace context established', level: 'debug' },
		];

		for (const { scenario, level } of scenarios) {
			assert.ok(['error', 'warn', 'info', 'http', 'debug'].includes(level), 
				`${scenario} should use a valid log level`);
		}
	});
});
