import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { AuthenticationError } from '../errors';
import { log } from '../config/logger';
import { PasswordResetToken } from '../models/PasswordResetToken';
import { User } from '../models/User';
import { ForgotPasswordInput, ResetPasswordInput } from '../schemas/password-reset.schema';
import { hashPassword } from './auth.service';
import { passwordResetEmailSender } from './password-reset-email.service';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_TOKEN_EXPIRATION_MINUTES = 30;
const GENERIC_FORGOT_PASSWORD_MESSAGE =
	"If an account exists for this email, we've sent instructions to reset your password.";
const INVALID_RESET_TOKEN_MESSAGE = 'This reset link is invalid or has expired.';

function hashResetToken(token: string): string {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

function getSafeErrorCode(error: unknown): string {
	if (typeof error === 'object' && error !== null && 'code' in error) {
		const code = (error as { code?: unknown }).code;
		if (typeof code === 'string' || typeof code === 'number') {
			return String(code);
		}
	}
	return 'UNKNOWN';
}

async function createAndSendResetEmail(email: string): Promise<void> {
	try {
		const user = await User.findOne({
			email: email.trim().toLowerCase(),
			status: 'active',
		}).select('_id email');

		if (!user) {
			return;
		}

		const token = randomBytes(32).toString('hex');
		const tokenHash = hashResetToken(token);
		const now = new Date();
		const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS);
		const session = await mongoose.startSession();

		try {
			await session.withTransaction(async () => {
				await PasswordResetToken.updateMany(
					{ userId: user._id, usedAt: null },
					{ $set: { usedAt: now } },
					{ session }
				);
				await PasswordResetToken.create(
					[{ userId: user._id, tokenHash, expiresAt, usedAt: null }],
					{ session }
				);
			});
		} finally {
			await session.endSession();
		}

		await passwordResetEmailSender.send({
			to: user.email,
			token,
			expiresInMinutes: RESET_TOKEN_EXPIRATION_MINUTES,
		});
	} catch (error) {
		log.error('Password reset request processing failed.', {
			provider: 'password-reset',
			code: getSafeErrorCode(error),
		});
	}
}

export async function requestPasswordReset(
	input: ForgotPasswordInput
): Promise<void> {
	await createAndSendResetEmail(input.email);
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
	const tokenHash = hashResetToken(input.token);
	const now = new Date();
	const validToken = await PasswordResetToken.findOne({
		tokenHash,
		usedAt: null,
		expiresAt: { $gt: now },
	});

	if (!validToken) {
		throw new AuthenticationError(INVALID_RESET_TOKEN_MESSAGE);
	}

	const passwordHash = await hashPassword(input.password);
	const session = await mongoose.startSession();

	try {
		await session.withTransaction(async () => {
			const consumedToken = await PasswordResetToken.findOneAndUpdate(
				{
					_id: validToken._id,
					tokenHash,
					usedAt: null,
					expiresAt: { $gt: now },
				},
				{ $set: { usedAt: now } },
				{ new: true, session }
			);

			if (!consumedToken) {
				throw new AuthenticationError(INVALID_RESET_TOKEN_MESSAGE);
			}

			const updatedUser = await User.updateOne(
				{ _id: consumedToken.userId, status: 'active' },
				{ $set: { password: passwordHash } },
				{ session }
			);

			if (updatedUser.matchedCount !== 1) {
				throw new AuthenticationError(INVALID_RESET_TOKEN_MESSAGE);
			}
		});
	} finally {
		await session.endSession();
	}
}

export const passwordResetMessages = {
	forgotPassword: GENERIC_FORGOT_PASSWORD_MESSAGE,
	invalidToken: INVALID_RESET_TOKEN_MESSAGE,
};