import { z } from 'zod';

/**
 * Registration request schema
 */
export const registerSchema = z.object({
	email: z
		.string({ message: 'Email is required.' })
		.trim()
		.toLowerCase()
		.email({ message: 'Invalid email address.' })
		.min(1, { message: 'Email is required.' }),
	password: z
		.string({ message: 'Password is required.' })
		.min(8, { message: 'Password must be at least 8 characters long.' })
		.max(128, { message: 'Password must not exceed 128 characters.' }),
	firstName: z
		.string({ message: 'First name is required.' })
		.trim()
		.min(1, { message: 'First name is required.' })
		.max(100, { message: 'First name must not exceed 100 characters.' }),
	lastName: z
		.string({ message: 'Last name is required.' })
		.trim()
		.min(1, { message: 'Last name is required.' })
		.max(100, { message: 'Last name must not exceed 100 characters.' }),
	workspaceName: z
		.string({ message: 'Workspace name is required.' })
		.trim()
		.min(1, { message: 'Workspace name is required.' })
		.max(100, { message: 'Workspace name must not exceed 100 characters.' }),
});

export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * Login request schema
 */
export const loginSchema = z.object({
	email: z
		.string({ message: 'Email is required.' })
		.trim()
		.toLowerCase()
		.email({ message: 'Invalid email address.' })
		.min(1, { message: 'Email is required.' }),
	password: z
		.string({ message: 'Password is required.' })
		.min(1, { message: 'Password is required.' }),
});

export type LoginInput = z.infer<typeof loginSchema>;
