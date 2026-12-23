import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
  createContentController,
  getContentsController,
  getContentController,
  scheduleContentController,
  updateContentController,
} from '../controllers/content.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const contentRouter = Router();

contentRouter.post(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.createContent),
  createContentController
);
contentRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listContent),
  getContentsController
);
contentRouter.get(
  '/:id',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getContent),
  getContentController
);
contentRouter.patch(
  '/:id',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.updateContent),
  updateContentController
);
contentRouter.patch(
  '/:id/schedule',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.scheduleContent),
  scheduleContentController
);

export default contentRouter;
