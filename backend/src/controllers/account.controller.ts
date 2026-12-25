import { NextFunction, Request, Response } from 'express';
import { ChangePasswordInput, endpoints, UpdateAccountInput } from '../contracts';
import { changePassword, getAccount, signOutOthers, updateAccount } from '../services/account.service';
import type { NewSession } from '../services/session.service';
import { respond } from '../utils/respond';
import { toUser } from '../utils/serializers';
import { sessionTokenOf, setSessionCookie } from '../utils/session-cookie';

/** The login of this browser goes on, with a new secret. */
function keepLogin(res: Response, session: NewSession | null): void {
  if (session) setSessionCookie(res, session);
}

export async function getAccountController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { user, otherLogins } = await getAccount(req.userId!, sessionTokenOf(req));
    respond(res, endpoints.getAccount, {
      data: { user: toUser(user), emailVerified: user.emailVerified, otherLogins },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateAccountController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await updateAccount(req.userId!, req.body as UpdateAccountInput);
    respond(res, endpoints.updateAccount, { data: toUser(user) });
  } catch (error) {
    next(error);
  }
}

export async function changePasswordController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    keepLogin(res, await changePassword(req.userId!, req.body as ChangePasswordInput, sessionTokenOf(req)));
    respond(res, endpoints.changePassword, { data: { message: 'Your password is changed.' } });
  } catch (error) {
    next(error);
  }
}

export async function signOutOthersController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    keepLogin(res, await signOutOthers(req.userId!, sessionTokenOf(req)));
    respond(res, endpoints.signOutOthers, { data: { message: 'All other logins are ended.' } });
  } catch (error) {
    next(error);
  }
}
