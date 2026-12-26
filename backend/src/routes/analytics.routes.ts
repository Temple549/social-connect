import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { getMetricsSummaryController, listMetricsController } from '../controllers/analytics.controller';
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

analyticsRouter.get(
  '/summary',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getMetricsSummary),
  getMetricsSummaryController
);

export default analyticsRouter;
