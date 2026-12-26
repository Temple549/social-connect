import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
  createContentController,
  deleteContentController,
  getContentsController,
  getContentController,
  moveContentController,
  scheduleContentController,
  unscheduleContentController,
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

contentRouter.patch(
  '/:id/time',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.moveContent),
  moveContentController
);

contentRouter.post(
  '/:id/unschedule',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.unscheduleContent),
  unscheduleContentController
);

contentRouter.delete(
  '/:id',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.deleteContent),
  deleteContentController
);

export default contentRouter;
