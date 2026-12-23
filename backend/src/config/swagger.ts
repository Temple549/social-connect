import swaggerJsdoc from 'swagger-jsdoc';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { registerSchema, loginSchema } from '../schemas/auth.schema';
import { createContentSchema, updateContentSchema } from '../schemas/content.schema';
import env from './env';

/**
 * Convert Zod schemas to OpenAPI-compatible JSON schemas
 */
const registerJsonSchema = zodToJsonSchema(registerSchema as any, 'RegisterInput');
const loginJsonSchema = zodToJsonSchema(loginSchema as any, 'LoginInput');
const createContentJsonSchema = zodToJsonSchema(createContentSchema as any, 'CreateContentInput');
const updateContentJsonSchema = zodToJsonSchema(updateContentSchema as any, 'UpdateContentInput');

// Extract definitions safely
const getDefinition = (schema: any, name: string) => {
	return schema?.definitions?.[name] || {};
};

/**
 * OpenAPI 3.0 specification for Social Connect API
 */
const swaggerDefinition = {
	openapi: '3.0.0',
	info: {
		title: 'Social Connect API',
		version: '1.0.0',
		description: 'Multi-tenant social media management platform API for scheduling content, managing social accounts, and monitoring campaigns across Facebook and Instagram.',
		contact: {
			name: 'Social Connect',
		},
	},
	servers: [
		{
			url: `http://localhost:${env.PORT}/api/${env.API_VERSION}`,
			description: 'Development server',
		},
		{
			url: `https://api.socialconnect.com/api/${env.API_VERSION}`,
			description: 'Production server',
		},
	],
	tags: [
		{ name: 'Authentication', description: 'User registration and login' },
		{ name: 'Content', description: 'Content creation, scheduling, and management' },
		{ name: 'Media', description: 'Media upload and management for content' },
		{ name: 'Social Accounts', description: 'Connect and manage Facebook/Instagram accounts' },
		{ name: 'Comments', description: 'Retrieve and reply to social media comments' },
		{ name: 'Analytics', description: 'Dashboard analytics and insights' },
		{ name: 'Campaigns', description: 'Ad campaign monitoring and metrics' },
	],
	components: {
		securitySchemes: {
			bearerAuth: {
				type: 'http',
				scheme: 'bearer',
				bearerFormat: 'JWT',
				description: 'JWT access token obtained from /auth/login or /auth/register',
			},
		},
		schemas: {
			// Request schemas from Zod
			RegisterInput: getDefinition(registerJsonSchema, 'RegisterInput'),
			LoginInput: getDefinition(loginJsonSchema, 'LoginInput'),
			CreateContentInput: getDefinition(createContentJsonSchema, 'CreateContentInput'),
			UpdateContentInput: getDefinition(updateContentJsonSchema, 'UpdateContentInput'),
			
			// Response schemas
			Error: {
				type: 'object',
				properties: {
					error: {
						type: 'object',
						properties: {
							code: {
								type: 'string',
								description: 'Machine-readable error code',
								example: 'VALIDATION_ERROR',
							},
							message: {
								type: 'string',
								description: 'Human-readable error message',
								example: 'Validation failed.',
							},
							data: {
								type: 'object',
								description: 'Additional error context (field-level validation errors, etc.)',
								example: { fields: { email: 'Invalid email address.' } },
							},
						},
						required: ['code', 'message'],
					},
				},
			},
			AuthResponse: {
				type: 'object',
				properties: {
					accessToken: {
						type: 'string',
						description: 'JWT access token for authentication',
					},
					user: {
						type: 'object',
						properties: {
							id: { type: 'string' },
							email: { type: 'string' },
							firstName: { type: 'string' },
							lastName: { type: 'string' },
							status: { type: 'string', enum: ['active', 'inactive'] },
						},
					},
					workspace: {
						type: 'object',
						properties: {
							id: { type: 'string' },
							name: { type: 'string' },
							status: { type: 'string', enum: ['active', 'inactive'] },
						},
					},
				},
			},
			Content: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Content ID' },
					workspace: { type: 'string', description: 'Workspace ID' },
					createdBy: { type: 'string', description: 'User ID who created the content' },
					caption: { type: 'string', description: 'Content caption (max 2200 chars)' },
					status: {
						type: 'string',
						enum: ['draft', 'scheduled', 'published', 'failed'],
						description: 'Content status',
					},
					scheduledAt: {
						type: 'string',
						format: 'date-time',
						description: 'Scheduled publication time (ISO 8601)',
					},
					createdAt: { type: 'string', format: 'date-time' },
					updatedAt: { type: 'string', format: 'date-time' },
				},
			},
			Media: {
				type: 'object',
				properties: {
					id: { type: 'string' },
					content: { type: 'string', description: 'Content ID this media belongs to' },
					workspace: { type: 'string' },
					uploadedBy: { type: 'string' },
					type: { type: 'string', enum: ['image', 'video'] },
					url: { type: 'string', description: 'Cloudinary media URL' },
					publicId: { type: 'string', description: 'Cloudinary public ID' },
					fileName: { type: 'string' },
					mimeType: { type: 'string' },
					size: { type: 'number', description: 'File size in bytes' },
					createdAt: { type: 'string', format: 'date-time' },
					updatedAt: { type: 'string', format: 'date-time' },
				},
			},
		},
		responses: {
			UnauthorizedError: {
				description: 'Authentication failed or token missing',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'AUTHENTICATION_ERROR',
								message: 'Authentication failed.',
							},
						},
					},
				},
			},
			ForbiddenError: {
				description: 'Insufficient permissions or cross-workspace access denied',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'AUTHORIZATION_ERROR',
								message: 'You do not have permission to access this resource.',
							},
						},
					},
				},
			},
			NotFoundError: {
				description: 'Resource not found',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'NOT_FOUND',
								message: 'Resource not found.',
								data: { resourceType: 'Content' },
							},
						},
					},
				},
			},
			ValidationError: {
				description: 'Request validation failed',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'VALIDATION_ERROR',
								message: 'Validation failed.',
								data: {
									fields: {
										email: 'Invalid email address.',
										password: 'Password must be at least 8 characters long.',
									},
								},
							},
						},
					},
				},
			},
			ConflictError: {
				description: 'Resource conflict (e.g., duplicate email, invalid state)',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'CONFLICT',
								message: 'An account with that email already exists.',
							},
						},
					},
				},
			},
			RateLimitError: {
				description: 'Too many requests',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'RATE_LIMIT_EXCEEDED',
								message: 'Too many requests. Please try again later.',
								data: { retryAfter: 60 },
							},
						},
					},
				},
			},
			InternalServerError: {
				description: 'Internal server error',
				content: {
					'application/json': {
						schema: { $ref: '#/components/schemas/Error' },
						example: {
							error: {
								code: 'INTERNAL_SERVER_ERROR',
								message: 'Internal server error.',
							},
						},
					},
				},
			},
		},
	},
};

const options: swaggerJsdoc.Options = {
	definition: swaggerDefinition,
	// Path to API route files for JSDoc comments
	apis: ['./src/routes/*.ts', './src/controllers/*.ts'],
};

export const swaggerSpec = swaggerJsdoc(options);
