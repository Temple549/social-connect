/**
 * Tests for centralized error model and Zod validation
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	AppError,
	ValidationError,
	AuthenticationError,
	AuthorizationError,
	NotFoundError,
	ConflictError,
	TenantIsolationError,
	ExternalServiceError,
	RateLimitError,
} from '../errors';
import { registerSchema, loginSchema } from '../schemas/auth.schema';

describe('Centralized Error Model', () => {
	it('should create AppError with proper properties', () => {
		const error = new AppError('Test error', 'TEST_CODE', 400, true, { field: 'value' });
		
		assert.equal(error.message, 'Test error');
		assert.equal(error.code, 'TEST_CODE');
		assert.equal(error.status, 400);
		assert.equal(error.isOperational, true);
		assert.deepEqual(error.data, { field: 'value' });
		assert.ok(error instanceof Error);
		assert.ok(error instanceof AppError);
	});

	it('should create ValidationError with 400 status', () => {
		const error = new ValidationError('Invalid input', { fields: { email: 'Invalid' } });
		
		assert.equal(error.code, 'VALIDATION_ERROR');
		assert.equal(error.status, 400);
		assert.equal(error.isOperational, true);
	});

	it('should create AuthenticationError with 401 status', () => {
		const error = new AuthenticationError('Invalid credentials');
		
		assert.equal(error.code, 'AUTHENTICATION_ERROR');
		assert.equal(error.status, 401);
		assert.equal(error.message, 'Invalid credentials');
	});

	it('should create AuthorizationError with 403 status', () => {
		const error = new AuthorizationError();
		
		assert.equal(error.code, 'AUTHORIZATION_ERROR');
		assert.equal(error.status, 403);
	});

	it('should create NotFoundError with 404 status', () => {
		const error = new NotFoundError('User not found', 'User');
		
		assert.equal(error.code, 'NOT_FOUND');
		assert.equal(error.status, 404);
		assert.deepEqual(error.data, { resourceType: 'User' });
	});

	it('should create ConflictError with 409 status', () => {
		const error = new ConflictError('Email already exists');
		
		assert.equal(error.code, 'CONFLICT');
		assert.equal(error.status, 409);
	});

	it('should create TenantIsolationError with 403 status and not operational', () => {
		const error = new TenantIsolationError();
		
		assert.equal(error.code, 'TENANT_ISOLATION_VIOLATION');
		assert.equal(error.status, 403);
		assert.equal(error.isOperational, false); // Security issue
	});

	it('should create ExternalServiceError with 502 status', () => {
		const error = new ExternalServiceError('Meta API unavailable', 'meta');
		
		assert.equal(error.code, 'EXTERNAL_SERVICE_ERROR');
		assert.equal(error.status, 502);
		assert.deepEqual(error.data, { provider: 'meta' });
	});

	it('should create RateLimitError with 429 status', () => {
		const error = new RateLimitError('Too many requests', 60);
		
		assert.equal(error.code, 'RATE_LIMIT_EXCEEDED');
		assert.equal(error.status, 429);
		assert.deepEqual(error.data, { retryAfter: 60 });
	});
});

describe('Zod Validation Schemas', () => {
	describe('registerSchema', () => {
		it('should validate valid registration data', () => {
			const validData = {
				email: '  TEST@EXAMPLE.COM  ',
				password: 'SecurePass123!',
				firstName: 'John',
				lastName: 'Doe',
				workspaceName: 'My Workspace',
			};

			const result = registerSchema.parse(validData);
			
			// Email should be trimmed and lowercased
			assert.equal(result.email, 'test@example.com');
			assert.equal(result.firstName, 'John');
			assert.equal(result.lastName, 'Doe');
		});

		it('should reject invalid email', () => {
			const invalidData = {
				email: 'not-an-email',
				password: 'SecurePass123!',
				firstName: 'John',
				lastName: 'Doe',
				workspaceName: 'My Workspace',
			};

			assert.throws(() => registerSchema.parse(invalidData));
		});

		it('should reject short password', () => {
			const invalidData = {
				email: 'test@example.com',
				password: 'short',
				firstName: 'John',
				lastName: 'Doe',
				workspaceName: 'My Workspace',
			};

			assert.throws(() => registerSchema.parse(invalidData));
		});

		it('should reject missing required fields', () => {
			const invalidData = {
				email: 'test@example.com',
				password: 'SecurePass123!',
			};

			assert.throws(() => registerSchema.parse(invalidData));
		});

		it('should reject empty strings', () => {
			const invalidData = {
				email: '',
				password: 'SecurePass123!',
				firstName: 'John',
				lastName: 'Doe',
				workspaceName: 'My Workspace',
			};

			assert.throws(() => registerSchema.parse(invalidData));
		});
	});

	describe('loginSchema', () => {
		it('should validate valid login data', () => {
			const validData = {
				email: '  TEST@EXAMPLE.COM  ',
				password: 'SecurePass123!',
			};

			const result = loginSchema.parse(validData);
			
			// Email should be trimmed and lowercased
			assert.equal(result.email, 'test@example.com');
			assert.equal(result.password, 'SecurePass123!');
		});

		it('should reject invalid email', () => {
			const invalidData = {
				email: 'not-an-email',
				password: 'SecurePass123!',
			};

			assert.throws(() => loginSchema.parse(invalidData));
		});

		it('should reject missing password', () => {
			const invalidData = {
				email: 'test@example.com',
			};

			assert.throws(() => loginSchema.parse(invalidData));
		});

		it('should reject empty strings', () => {
			const invalidData = {
				email: '',
				password: '',
			};

			assert.throws(() => loginSchema.parse(invalidData));
		});
	});
});
