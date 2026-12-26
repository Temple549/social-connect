import { Router } from 'express';
import { endpoints } from '../contracts';
import { getCalendarController } from '../controllers/calendar.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const calendarRouter = Router();

calendarRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getCalendar),
  getCalendarController
);

export default calendarRouter;
