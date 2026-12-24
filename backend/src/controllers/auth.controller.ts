import { NextFunction, Request, Response } from 'express';
import {
  endpoints,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '../contracts';
import { AuthResult, login, register } from '../services/auth.service';
import { passwordResetMessages, requestPasswordReset, resetPassword } from '../services/password-reset.service';
import { respond } from '../utils/respond';

function toAuthResult({ accessToken, user, workspace }: AuthResult) {
  return {
    accessToken,
    user: { ...user, id: user.id.toString() },
    workspace: { ...workspace, id: workspace.id.toString() },
  };
}

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await register(req.body as RegisterInput);
    respond(res, endpoints.register, { data: toAuthResult(result) });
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
    const result = await login(req.body as LoginInput);
    respond(res, endpoints.login, { data: toAuthResult(result) });
  } catch (error) {
    next(error);
  }
}

export async function forgotPasswordController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Not awaited: the response time must not reveal whether the account exists.
    void requestPasswordReset(req.body as ForgotPasswordInput);
    respond(res, endpoints.forgotPassword, { data: { message: passwordResetMessages.forgotPassword } });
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
    await resetPassword(req.body as ResetPasswordInput);
    respond(res, endpoints.resetPassword, {
      data: { message: 'Your password has been reset. Please sign in.' },
    });
  } catch (error) {
    next(error);
  }
}

export function protectedController(req: Request, res: Response): void {
  respond(res, endpoints.checkToken, { data: { userId: req.userId! } });
}
