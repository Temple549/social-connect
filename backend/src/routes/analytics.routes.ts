import { Router } from 'express';
import { listMetricsController } from '../controllers/analytics.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const analyticsRouter = Router();

analyticsRouter.get('/metrics', authenticate, requireWorkspace, listMetricsController);

export default analyticsRouter;