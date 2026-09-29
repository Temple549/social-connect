import { Router } from 'express';
import { selectAdAccountController } from '../controllers/ad-account-select.controller';
import { disconnectAdAccountController, listAdAccountsController } from '../controllers/ad-account-status.controller';
import { connectMetaController } from '../controllers/meta-connect.controller';
import { metaCallbackController } from '../controllers/meta-callback.controller';
import { selectMetaAccountController } from '../controllers/meta-account.controller';
import { disconnectMetaAccountController } from '../controllers/meta-disconnect.controller';
import { getMetaConnectionStatusController } from '../controllers/meta-status.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const metaConnectRouter = Router();

metaConnectRouter.get('/meta', authenticate, requireWorkspace, getMetaConnectionStatusController);
metaConnectRouter.get('/meta/connect', authenticate, requireWorkspace, connectMetaController);
metaConnectRouter.get('/meta/callback', metaCallbackController);
metaConnectRouter.post('/meta/select', authenticate, requireWorkspace, selectMetaAccountController);
metaConnectRouter.post('/meta/select-ad-account', authenticate, requireWorkspace, selectAdAccountController);
metaConnectRouter.delete('/meta/:accountId', authenticate, requireWorkspace, disconnectMetaAccountController);

// Ad account management routes
metaConnectRouter.get('/ad-accounts', authenticate, requireWorkspace, listAdAccountsController);
metaConnectRouter.delete('/ad-accounts/:id', authenticate, requireWorkspace, disconnectAdAccountController);

export default metaConnectRouter;
