import { Router } from 'express';
import { getInsightsController } from '../controllers/insights.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const insightsRouter = Router();

insightsRouter.get('/:id/insights', authenticate, requireWorkspace, getInsightsController);

export default insightsRouter;