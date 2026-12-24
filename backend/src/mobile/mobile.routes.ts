import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import env from '../config/env';
import type { LoginInput, RegisterInput } from '../contracts';
import { authenticate } from '../middleware/auth.middleware';
import { authRateLimiter, oauthRateLimiter } from '../middleware/rate-limit.middleware';
import { queryOf, validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';
import { AuthResult, login, register } from '../services/auth.service';
import { META_ADS_OAUTH_PERMISSIONS, META_OAUTH_PERMISSIONS } from '../services/meta-permissions';
import { buildMetaAuthorizationUrl, createMetaOAuthState } from '../services/meta.service';
import { respond } from '../utils/respond';
import { mobileEndpoints } from './contract';
import { issueRefreshToken, refreshSession, revokeSession } from './refresh-token.service';

const handle =
  (action: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    action(req, res).catch(next);
  };

async function toMobileSession({ accessToken, user, workspace }: AuthResult) {
  return {
    accessToken,
    refreshToken: await issueRefreshToken(user.id),
    user: { ...user, id: user.id.toString() },
    workspace: { ...workspace, id: workspace.id.toString() },
  };
}

const mobileRouter = Router();

mobileRouter.post(
  '/auth/register',
  authRateLimiter,
  validateRequest(mobileEndpoints.mobileRegister),
  handle(async (req, res) => {
    const session = await toMobileSession(await register(req.body as RegisterInput));
    respond(res, mobileEndpoints.mobileRegister, { data: session });
  })
);

mobileRouter.post(
  '/auth/login',
  authRateLimiter,
  validateRequest(mobileEndpoints.mobileLogin),
  handle(async (req, res) => {
    const session = await toMobileSession(await login(req.body as LoginInput));
    respond(res, mobileEndpoints.mobileLogin, { data: session });
  })
);

mobileRouter.post(
  '/auth/refresh',
  validateRequest(mobileEndpoints.mobileRefresh),
  handle(async (req, res) => {
    respond(res, mobileEndpoints.mobileRefresh, { data: await refreshSession(req.body.refreshToken) });
  })
);

mobileRouter.post(
  '/auth/logout',
  validateRequest(mobileEndpoints.mobileLogout),
  handle(async (req, res) => {
    await revokeSession(req.body.refreshToken);
    respond(res, mobileEndpoints.mobileLogout, { data: { message: 'Signed out.' } });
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
