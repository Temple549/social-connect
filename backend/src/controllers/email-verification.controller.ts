import { NextFunction, Request, Response } from 'express';
import {
	verifyEmail,
	resendVerificationEmail,
	emailVerificationMessages,
} from '../services/email-verification.service';
import { Types } from 'mongoose';

/**
 * Verify email with token
 * POST /auth/verify-email
 */
export async function verifyEmailController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		const { token } = req.body;

		if (!token || typeof token !== 'string') {
			res.status(400).json({ message: 'Verification token is required.' });
			return;
		}

		const result = await verifyEmail(token);

		res.status(200).json({
			message: emailVerificationMessages.emailVerified,
			email: result.email,
		});
	} catch (error) {
		next(error);
	}
}

/**
 * Resend verification email
 * POST /auth/resend-verification
 */
export async function resendVerificationEmailController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		// User must be authenticated to resend verification
		if (!req.userId) {
			res.status(401).json({ message: 'Authentication required.' });
			return;
		}

		await resendVerificationEmail(new Types.ObjectId(req.userId));

		res.status(200).json({
			message: emailVerificationMessages.resendSuccess,
		});
	} catch (error) {
		next(error);
	}
}
