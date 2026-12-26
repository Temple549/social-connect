import { createHash, randomBytes } from 'crypto';
import { Types } from 'mongoose';
import { User } from '../models/User';
import { EmailVerificationToken } from '../models/EmailVerificationToken';
import { resend } from '../config/resend';
import env from '../config/env';
import { AuthenticationError, ExternalServiceError, NotFoundError } from '../errors';
import { log } from '../config/logger';
import { APP_NAME } from '../contracts';

const TOKEN_LENGTH = 32; // 32 bytes = 64 hex characters
const TOKEN_EXPIRY_HOURS = 24;

/**
 * Generate a secure random token
 */
function generateToken(): string {
	return randomBytes(TOKEN_LENGTH).toString('hex');
}

/**
 * Hash a token for storage
 */
function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/**
 * Create email verification URL
 */
function createVerificationUrl(token: string): string {
	if (!env.FRONTEND_URL) {
		throw new Error('FRONTEND_URL is not configured.');
	}

	const verifyUrl = new URL('/auth/verify-email', env.FRONTEND_URL);
	verifyUrl.searchParams.set('token', token);
	return verifyUrl.toString();
}

/**
 * Send verification email to user. Fails if it could not be sent, so that nobody is told it was.
 */
export async function sendVerificationEmail(userId: Types.ObjectId, email: string): Promise<void> {
	// Generate secure token
	const token = generateToken();
	const tokenHash = hashToken(token);
	const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

	// Store hashed token in database
	await EmailVerificationToken.create({
		userId,
		tokenHash,
		expiresAt,
	});

	// Create verification URL
	const verificationUrl = createVerificationUrl(token);

	// Send email
	try {
		await resend.send({
			to: [{ email }],
			subject: `Verify your email address - ${APP_NAME}`,
			text: [
				`Welcome to ${APP_NAME}!`,
				'',
				'Please verify your email address to access all features.',
				'',
				`Click here to verify: ${verificationUrl}`,
				'',
				`This link expires in ${TOKEN_EXPIRY_HOURS} hours.`,
				'',
				'If you did not create an account, you can safely ignore this email.',
			].join('\n'),
			html: `
				<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
					<div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
						<h1 style="color: white; margin: 0; font-size: 28px;">Welcome to ${APP_NAME}!</h1>
					</div>
					<div style="background: #f7fafc; padding: 30px; border-radius: 0 0 10px 10px;">
						<p style="font-size: 16px; color: #2d3748; line-height: 1.6;">
							Thank you for creating an account with ${APP_NAME}.
						</p>
						<p style="font-size: 16px; color: #2d3748; line-height: 1.6;">
							To access all features and start managing your social media, please verify your email address:
						</p>
						<div style="text-align: center; margin: 30px 0;">
							<a href="${verificationUrl}" 
								style="background: #667eea; color: white; padding: 14px 32px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block; font-size: 16px;">
								Verify Email Address
							</a>
						</div>
						<p style="font-size: 14px; color: #718096; line-height: 1.6;">
							Or copy and paste this link into your browser:<br/>
							<a href="${verificationUrl}" style="color: #667eea; word-break: break-all;">${verificationUrl}</a>
						</p>
						<p style="font-size: 14px; color: #718096; margin-top: 30px;">
							This link expires in ${TOKEN_EXPIRY_HOURS} hours.
						</p>
						<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 30px 0;" />
						<p style="font-size: 12px; color: #a0aec0; line-height: 1.6;">
							If you did not create an account with ${APP_NAME}, you can safely ignore this email.
						</p>
					</div>
				</div>
			`,
		});

		log.info('Verification email sent', { userId: userId.toString() });
	} catch (error) {
		log.error('Failed to send verification email', {
			userId: userId.toString(),
			error: error instanceof Error ? error.message : 'Unknown error',
		});
		throw new ExternalServiceError('The email could not be sent. Please try again later.');
	}
}

/**
 * Verify email with token
 */
export async function verifyEmail(token: string): Promise<{ email: string; userId: Types.ObjectId }> {
	if (!token || token.length !== TOKEN_LENGTH * 2) {
		throw new AuthenticationError('Invalid verification token.');
	}

	const tokenHash = hashToken(token);

	// Find token in database
	const verificationToken = await EmailVerificationToken.findOne({
		tokenHash,
		verifiedAt: null,
		expiresAt: { $gt: new Date() },
	}).select('+tokenHash');

	if (!verificationToken) {
		throw new AuthenticationError('Invalid or expired verification token.');
	}

	// Find user
	const user = await User.findById(verificationToken.userId);
	if (!user) {
		throw new NotFoundError('User not found.');
	}

	// Check if already verified
	if (user.emailVerified) {
		// Already verified - this is fine, just return success
		return { email: user.email, userId: user._id };
	}

	// Mark token as used
	verificationToken.verifiedAt = new Date();
	await verificationToken.save();

	// Update user
	user.emailVerified = true;
	user.emailVerifiedAt = new Date();
	await user.save();

	log.info('Email verified successfully', { userId: user._id.toString() });

	return { email: user.email, userId: user._id };
}

/**
 * Resend verification email. Resolves to what the user is told.
 */
export async function resendVerificationEmail(userId: Types.ObjectId): Promise<string> {
	const user = await User.findById(userId);
	if (!user) {
		throw new NotFoundError('User not found.');
	}

	if (user.emailVerified) {
		// No need to send again
		return emailVerificationMessages.alreadyVerified;
	}

	// Invalidate old tokens by creating a new one
	// (old tokens will expire naturally)
	await sendVerificationEmail(user._id, user.email);
	return emailVerificationMessages.resendSuccess;
}

/**
 * Check if user's email is verified
 */
export async function isEmailVerified(userId: Types.ObjectId): Promise<boolean> {
	const user = await User.findById(userId).select('emailVerified');
	return user?.emailVerified ?? false;
}

export const emailVerificationMessages = {
	emailSent: 'A verification email has been sent to your email address.',
	emailVerified: 'Your email has been verified successfully!',
	alreadyVerified: 'Your email is already verified.',
	resendSuccess: 'Verification email has been resent.',
};
