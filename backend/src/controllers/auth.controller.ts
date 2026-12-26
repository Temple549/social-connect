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
import { endSession, renewSession, startSession } from '../services/session.service';
import { respond } from '../utils/respond';
import { clearSessionCookie, sessionTokenOf, setSessionCookie } from '../utils/session-cookie';

/** Leaves out what only the server may know. */
function toAuthResult({ accessToken, expiresIn, user, workspace }: AuthResult) {
  return {
    accessToken,
    expiresIn,
    user: { ...user, id: user.id.toString() },
    workspace: { ...workspace, id: workspace.id.toString() },
  };
}

/** Remember this login in the browser, instead of the one it had before. */
async function rememberLogin(req: Request, res: Response, result: AuthResult, isKept: boolean): Promise<void> {
  await endSession(sessionTokenOf(req));
  setSessionCookie(res, await startSession(result, isKept));
}

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await register(req.body as RegisterInput);
    await rememberLogin(req, res, result, false);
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
    const input = req.body as LoginInput;
    const result = await login(input);
    await rememberLogin(req, res, result, input.keepSignedIn ?? false);
    respond(res, endpoints.login, { data: toAuthResult(result) });
  } catch (error) {
    next(error);
  }
}

export async function renewSessionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await renewSession(sessionTokenOf(req));
    respond(res, endpoints.renewSession, { data: toAuthResult(result) });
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
    await endSession(sessionTokenOf(req));
    clearSessionCookie(res);
    respond(res, endpoints.logout, { data: { message: 'You are signed out.' } });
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
