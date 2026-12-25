import { Router } from 'express';
import { endpoints } from '../contracts';
import { getDashboardController } from '../controllers/dashboard.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const dashboardRouter = Router();

dashboardRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getDashboard),
  getDashboardController
);

export default dashboardRouter;
