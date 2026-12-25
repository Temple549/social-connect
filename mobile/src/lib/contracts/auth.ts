// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import { idSchema } from './common';
import { isTimeZone } from './time-zone';

const emailSchema = z
  .string({ message: 'Email is required.' })
  .trim()
  .toLowerCase()
  .email({ message: 'Invalid email address.' })
  .max(254, { message: 'Email address is too long.' });

const newPasswordSchema = z
  .string({ message: 'Password is required.' })
  .min(8, { message: 'Password must be at least 8 characters long.' })
  .max(128, { message: 'Password must not exceed 128 characters.' });

// Name limits match the User model, which rejects anything longer.
export const registerSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  firstName: z
    .string({ message: 'First name is required.' })
    .trim()
    .min(1, { message: 'First name is required.' })
    .max(20, { message: 'First name must not exceed 20 characters.' }),
  lastName: z
    .string({ message: 'Last name is required.' })
    .trim()
    .min(1, { message: 'Last name is required.' })
    .max(50, { message: 'Last name must not exceed 50 characters.' }),
  workspaceName: z
    .string({ message: 'Workspace name is required.' })
    .trim()
    .min(1, { message: 'Workspace name is required.' })
    .max(100, { message: 'Workspace name must not exceed 100 characters.' }),
  /** The browser's zone. One the server does not know is ignored, so it never blocks signing up. */
  timeZone: z.string().max(100).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string({ message: 'Password is required.' })
    .min(1, { message: 'Password is required.' }),
  /** Up to 30 days in this browser, instead of until it is closed. */
  keepSignedIn: z.boolean().optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z
    .string({ message: 'Reset token is required.' })
    .regex(/^[a-f0-9]{64}$/i, { message: 'Reset token is invalid.' }),
  password: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  token: z
    .string({ message: 'Verification token is required.' })
    .min(1, { message: 'Verification token is required.' }),
});

export const userSchema = z.object({
  id: idSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  status: z.enum(['active', 'suspended']),
});
export type User = z.infer<typeof userSchema>;

export const workspaceSchema = z.object({
  id: idSchema,
  name: z.string(),
  status: z.enum(['active', 'suspended']),
  /** The zone all times are shown and chosen in, such as "Africa/Lagos"; null until chosen. */
  timeZone: z.string().nullable(),
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const updateWorkspaceSchema = z.object({
  timeZone: z
    .string({ message: 'A time zone is required.' })
    .max(100, { message: 'This time zone is not known.' })
    .refine(isTimeZone, { message: 'This time zone is not known.' }),
});
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

export const authResultSchema = z.object({
  accessToken: z.string(),
  /** Seconds until the access token ends. Then `renewSession` gives a new one. */
  expiresIn: z.number().int().positive(),
  user: userSchema,
  workspace: workspaceSchema,
});
export type AuthResult = z.infer<typeof authResultSchema>;
