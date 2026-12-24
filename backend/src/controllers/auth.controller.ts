import { NextFunction, Request, Response } from 'express';
import { AuthResult, login, LoginInput, register, RegisterInput } from '../services/auth.service';
import { issueRefreshToken, refreshSession, revokeSession } from '../services/refresh-token.service';

/** Clients that can store a refresh token securely opt in; browsers keep access-token-only sessions. */
async function withRefreshToken(
	body: unknown,
	result: AuthResult
): Promise<AuthResult & { refreshToken?: string }> {
	const wantsRefreshToken =
		typeof body === 'object' && body !== null && 'client' in body && body.client === 'mobile';

	return wantsRefreshToken
		? { ...result, refreshToken: await issueRefreshToken(result.user.id) }
		: result;
}

function getRefreshToken(req: Request): string | undefined {
	const token = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
	return typeof token === 'string' && token.trim() ? token : undefined;
}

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

		res.status(201).json(await withRefreshToken(req.body, result));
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

		res.status(200).json(await withRefreshToken(req.body, result));
	} catch (error) {
		next(error);
	}
}

export async function refreshController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		const refreshToken = getRefreshToken(req);
		if (!refreshToken) {
			res.status(400).json({ message: 'refreshToken is required.' });
			return;
		}

		res.status(200).json(await refreshSession(refreshToken));
	} catch (error) {
		next(error);
	}
}

export async function logoutController(
	req: Request,
	res: Response,
	next: NextFunction
): Promise<void> {
	try {
		const refreshToken = getRefreshToken(req);
		if (!refreshToken) {
			res.status(400).json({ message: 'refreshToken is required.' });
			return;
		}

		await revokeSession(refreshToken);
		res.status(200).json({ message: 'Signed out.' });
	} catch (error) {
		next(error);
	}
}

export function protectedController(req: Request, res: Response): void {
	res.status(200).json({ userId: req.userId });
}
