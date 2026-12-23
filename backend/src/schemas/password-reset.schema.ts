import { z } from 'zod';

export const forgotPasswordSchema = z.object({
	email: z
		.string({ message: 'Email is required.' })
		.trim()
		.toLowerCase()
		.email({ message: 'Invalid email address.' })
		.max(254, { message: 'Email address is too long.' }),
});

export const resetPasswordSchema = z.object({
	token: z
		.string({ message: 'Reset token is required.' })
		.regex(/^[a-f0-9]{64}$/i, { message: 'Reset token is invalid.' }),
	password: z
		.string({ message: 'Password is required.' })
		.min(8, { message: 'Password must be at least 8 characters long.' })
		.max(128, { message: 'Password must not exceed 128 characters.' }),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;