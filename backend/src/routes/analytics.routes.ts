import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { listMetricsController } from '../controllers/analytics.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const analyticsRouter = Router();

analyticsRouter.get(
  '/metrics',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listMetrics),
  listMetricsController
);

export default analyticsRouter;
