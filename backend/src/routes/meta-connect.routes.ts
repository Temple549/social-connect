import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { selectAdAccountController } from '../controllers/ad-account-select.controller';
import { disconnectAdAccountController, listAdAccountsController } from '../controllers/ad-account-status.controller';
import { connectMetaAdsController, connectMetaController } from '../controllers/meta-connect.controller';
import { completeMetaConnectionController, metaRedirectController } from '../controllers/meta-callback.controller';
import { verifySocialAccountController } from '../controllers/meta-verify.controller';
import { selectMetaAccountController } from '../controllers/meta-account.controller';
import { disconnectMetaAccountController } from '../controllers/meta-disconnect.controller';
import { getMetaConnectionStatusController } from '../controllers/meta-status.controller';
import { authenticate } from '../middleware/auth.middleware';
import { oauthRateLimiter } from '../middleware/rate-limit.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const metaConnectRouter = Router();

metaConnectRouter.get('/meta', authenticate, requireWorkspace, getMetaConnectionStatusController);
metaConnectRouter.get(
  '/meta/connect',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(endpoints.connectMeta),
  connectMetaController
);
metaConnectRouter.get('/meta/connect-ads', authenticate, requireWorkspace, oauthRateLimiter, connectMetaAdsController);
metaConnectRouter.get('/meta/callback', validateRequest(endpoints.metaCallback), metaRedirectController);
metaConnectRouter.post(
  '/meta/callback',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(endpoints.completeMetaConnection),
  completeMetaConnectionController
);
metaConnectRouter.post(
  '/meta/:accountId/verify',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(endpoints.verifySocialAccount),
  verifySocialAccountController
);
metaConnectRouter.post(
  '/meta/select',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(endpoints.selectSocialAccount),
  selectMetaAccountController
);
metaConnectRouter.post(
  '/meta/select-ad-account',
  authenticate,
  requireWorkspace,
  oauthRateLimiter,
  validateRequest(endpoints.selectAdAccount),
  selectAdAccountController
);
metaConnectRouter.delete(
  '/meta/:accountId',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.disconnectSocialAccount),
  disconnectMetaAccountController
);

// Ad account management routes
metaConnectRouter.get('/ad-accounts', authenticate, requireWorkspace, listAdAccountsController);
metaConnectRouter.delete(
  '/ad-accounts/:id',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.disconnectAdAccount),
  disconnectAdAccountController
);

export default metaConnectRouter;
