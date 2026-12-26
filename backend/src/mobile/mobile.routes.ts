import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import env from '../config/env';
import type { ChangePasswordInput, LoginInput, RegisterInput } from '../contracts';
import { AuthenticationError } from '../errors';
import { authenticate } from '../middleware/auth.middleware';
import {
  newAccountRateLimiter,
  oauthRateLimiter,
  passwordChangeRateLimiter,
  renewRateLimiter,
  signInRateLimiters,
} from '../middleware/rate-limit.middleware';
import { queryOf, validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';
import { changePassword, getAccount, signOutOthers } from '../services/account.service';
import { AuthResult, login, register } from '../services/auth.service';
import { META_ADS_OAUTH_PERMISSIONS, META_OAUTH_PERMISSIONS } from '../services/meta-permissions';
import { buildMetaAuthorizationUrl, createMetaOAuthState } from '../services/meta.service';
import { endSession, renewSession, startSession, type NewSession } from '../services/session.service';
import { respond } from '../utils/respond';
import { toUser } from '../utils/serializers';
import { APP_STORES, MINIMUM_APP_VERSION } from './app-version';
import { mobileEndpoints } from './contract';

const handle =
  (action: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    action(req, res).catch(next);
  };

/** Leaves out what only the server may know. */
function toAuthResult({ accessToken, expiresIn, user, workspace }: AuthResult) {
  return {
    accessToken,
    expiresIn,
    user: { ...user, id: user.id.toString() },
    workspace: { ...workspace, id: workspace.id.toString() },
  };
}

/** A phone belongs to one person, so its login is kept, as with "Keep me signed in". */
async function signInApp(result: AuthResult) {
  const { token } = await startSession(result, true);
  return { ...toAuthResult(result), loginToken: token };
}

/** The login of this app goes on with a new secret, unless it had already ended. */
function continued(session: NewSession | null): { loginToken: string } {
  if (!session) throw new AuthenticationError('Your session has ended. Please sign in again.');
  return { loginToken: session.token };
}

const mobileRouter = Router();

mobileRouter.get('/app', (_req, res) => {
  respond(res, mobileEndpoints.mobileApp, {
    data: { minimumVersion: MINIMUM_APP_VERSION, stores: APP_STORES },
  });
});

mobileRouter.post(
  '/auth/register',
  newAccountRateLimiter,
  validateRequest(mobileEndpoints.mobileRegister),
  handle(async (req, res) => {
    const session = await signInApp(await register(req.body as RegisterInput));
    respond(res, mobileEndpoints.mobileRegister, { data: session });
  })
);

mobileRouter.post(
  '/auth/login',
  signInRateLimiters,
  validateRequest(mobileEndpoints.mobileLogin),
  handle(async (req, res) => {
    const session = await signInApp(await login(req.body as LoginInput));
    respond(res, mobileEndpoints.mobileLogin, { data: session });
  })
);

mobileRouter.post(
  '/auth/renew',
  renewRateLimiter,
  validateRequest(mobileEndpoints.mobileRenew),
  handle(async (req, res) => {
    const result = await renewSession(req.body.loginToken);
    respond(res, mobileEndpoints.mobileRenew, { data: toAuthResult(result) });
  })
);

mobileRouter.post(
  '/auth/logout',
  validateRequest(mobileEndpoints.mobileLogout),
  handle(async (req, res) => {
    await endSession(req.body.loginToken);
    respond(res, mobileEndpoints.mobileLogout, { data: { message: 'Signed out.' } });
  })
);

mobileRouter.post(
  '/auth/account',
  authenticate,
  validateRequest(mobileEndpoints.mobileAccount),
  handle(async (req, res) => {
    const { user, otherLogins } = await getAccount(req.userId!, req.body.loginToken);
    respond(res, mobileEndpoints.mobileAccount, {
      data: { user: toUser(user), emailVerified: user.emailVerified, otherLogins },
    });
  })
);

mobileRouter.post(
  '/auth/change-password',
  authenticate,
  validateRequest(mobileEndpoints.mobileChangePassword),
  passwordChangeRateLimiter,
  handle(async (req, res) => {
    const { loginToken, ...passwords } = req.body as ChangePasswordInput & { loginToken: string };
    const session = await changePassword(req.userId!, passwords, loginToken);
    respond(res, mobileEndpoints.mobileChangePassword, { data: continued(session) });
  })
);

mobileRouter.post(
  '/auth/sign-out-others',
  authenticate,
  validateRequest(mobileEndpoints.mobileSignOutOthers),
  handle(async (req, res) => {
    const session = await signOutOthers(req.userId!, req.body.loginToken);
    respond(res, mobileEndpoints.mobileSignOutOthers, { data: continued(session) });
  })
);

mobileRouter.get(
  '/meta/connect',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(mobileEndpoints.mobileConnectMeta),
  handle(async (req, res) => {
    const { purpose, rerequest } = queryOf(req, mobileEndpoints.mobileConnectMeta);
    const state = await createMetaOAuthState(req.userId!, req.workspaceId!, purpose, 'mobile');
    // Same permissions and options as the web app's connect endpoints.
    const url =
      purpose === 'ads'
        ? buildMetaAuthorizationUrl(state, META_ADS_OAUTH_PERMISSIONS)
        : buildMetaAuthorizationUrl(state, META_OAUTH_PERMISSIONS, {
            rerequest: rerequest === 'true',
            configId: env.META_LOGIN_CONFIG_ID,
          });
    respond(res, mobileEndpoints.mobileConnectMeta, { data: { url } });
  })
);

export default mobileRouter;
