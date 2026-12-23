import { NextFunction, Request, Response } from 'express';
import { login, register } from '../services/auth.service';
import { RegisterInput, LoginInput } from '../schemas/auth.schema';
import { ForgotPasswordInput, ResetPasswordInput } from '../schemas/password-reset.schema';
import { requestPasswordReset, resetPassword, passwordResetMessages } from '../services/password-reset.service';

export async function registerController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		// Validation middleware ensures req.body is typed RegisterInput
		const registrationData = req.body as RegisterInput;
		const result = await register(registrationData);
		res.status(201).json(result);
	} catch (error) {
		next(error);
	}
}

export async function loginController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		// Validation middleware ensures req.body is typed LoginInput
		const loginData = req.body as LoginInput;
		const result = await login(loginData);
		res.status(200).json(result);
	} catch (error) {
		next(error);
	}
}

export function forgotPasswordController(
	req: Request,
	res: Response,
	next: NextFunction
): void {
	try {
		const input = req.body as ForgotPasswordInput;
		void requestPasswordReset(input);
		res.status(200).json({ message: passwordResetMessages.forgotPassword });
	} catch (error) {
		next(error);
	}
}

export async function resetPasswordController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		const input = req.body as ResetPasswordInput;
		await resetPassword(input);
		res.status(200).json({ message: 'Your password has been reset. Please sign in.' });
	} catch (error) {
		next(error);
	}
}

export function protectedController(req: Request, res: Response): void {
	res.status(200).json({ userId: req.userId });
}
