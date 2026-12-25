import { Router } from 'express';
import { endpoints } from '../contracts';
import {
  getNotificationsController,
  markNotificationsSeenController,
} from '../controllers/notification.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const notificationRouter = Router();

notificationRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getNotifications),
  getNotificationsController
);
notificationRouter.post(
  '/seen',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.markNotificationsSeen),
  markNotificationsSeenController
);

export default notificationRouter;
