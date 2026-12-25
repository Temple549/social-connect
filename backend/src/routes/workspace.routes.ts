import { Router } from 'express';
import { endpoints } from '../contracts';
import { getWorkspaceController, updateWorkspaceController } from '../controllers/workspace.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const workspaceRouter = Router();

workspaceRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getWorkspace),
  getWorkspaceController
);
workspaceRouter.patch(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.updateWorkspace),
  updateWorkspaceController
);

export default workspaceRouter;
