import { Router } from 'express';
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

contentRouter.post('/', authenticate, requireWorkspace, createContentController);
contentRouter.get('/', authenticate, requireWorkspace, getContentsController);
contentRouter.get('/:id', authenticate, requireWorkspace, getContentController);
contentRouter.patch('/:id', authenticate, requireWorkspace, updateContentController);
contentRouter.patch('/:id/schedule', authenticate, requireWorkspace, scheduleContentController);

export default contentRouter;
