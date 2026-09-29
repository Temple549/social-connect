import { NextFunction, Request, Response } from 'express';
import { login, LoginInput, register, RegisterInput } from '../services/auth.service';

export async function registerController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		const registrationData = req.body as Partial<RegisterInput> | undefined;
		const requiredFields: Array<keyof RegisterInput> = [
			'email',
			'password',
			'firstName',
			'lastName',
			'workspaceName',
		];

		if (
			!registrationData ||
			requiredFields.some(
				(field) => typeof registrationData[field] !== 'string' || !registrationData[field]?.trim()
			)
		) {
			res.status(400).json({ message: 'All registration fields are required.' });
			return;
		}

		const result = await register(registrationData as RegisterInput);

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
		const loginData = req.body as Partial<LoginInput> | undefined;
		const requiredFields: Array<keyof LoginInput> = ['email', 'password'];

		if (
			!loginData ||
			requiredFields.some(
				(field) => typeof loginData[field] !== 'string' || !loginData[field]?.trim()
			)
		) {
			res.status(400).json({ message: 'Email and password are required.' });
			return;
		}

		const result = await login(loginData as LoginInput);

		res.status(200).json(result);
	} catch (error) {
		next(error);
	}
}

export function protectedController(req: Request, res: Response): void {
	res.status(200).json({ userId: req.userId });
}
