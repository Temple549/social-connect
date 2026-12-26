import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { getInsightsController } from '../controllers/insights.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const insightsRouter = Router();

insightsRouter.get(
  '/:id/insights',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getContentInsights),
  getInsightsController
);

export default insightsRouter;
