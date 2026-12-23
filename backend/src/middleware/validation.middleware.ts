import { NextFunction, Request, Response } from 'express';
import { z, ZodSchema } from 'zod';
import { ValidationError } from '../errors';

/**
 * Validation targets for request data
 */
type ValidationTarget = 'body' | 'query' | 'params';

/**
 * Creates a validation middleware for a Zod schema
 * 
 * @param schema - Zod schema to validate against
 * @param target - Which part of the request to validate (body, query, or params)
 * @returns Express middleware function
 * 
 * @example
 * router.post('/login', validate(loginSchema), loginController);
 */
export function validate(
	schema: ZodSchema,
	target: ValidationTarget = 'body'
) {
	return (req: Request, _res: Response, next: NextFunction): void => {
		try {
			const dataToValidate = req[target];
			const validated = schema.parse(dataToValidate);
			
			// Replace request data with validated & typed data
			req[target] = validated;
			
			next();
		} catch (error) {
			if (error instanceof z.ZodError) {
				// Extract field-level errors for better client feedback
				const fieldErrors: Record<string, string> = {};
				error.issues.forEach((err: z.ZodIssue) => {
					const field = err.path.join('.');
					fieldErrors[field] = err.message;
				});

				throw new ValidationError('Validation failed.', { fields: fieldErrors });
			}
			
			// Pass other errors to error handler
			next(error);
		}
	};
}

/**
 * Convenience middleware for body validation
 */
export function validateBody(schema: ZodSchema) {
	return validate(schema, 'body');
}

/**
 * Convenience middleware for query validation
 */
export function validateQuery(schema: ZodSchema) {
	return validate(schema, 'query');
}

/**
 * Convenience middleware for params validation
 */
export function validateParams(schema: ZodSchema) {
	return validate(schema, 'params');
}
