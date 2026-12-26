import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { getCalendar } from '../services/calendar.service';
import { respond } from '../utils/respond';

export async function getCalendarController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { from, to } = queryOf(req, endpoints.getCalendar);
    respond(res, endpoints.getCalendar, {
      data: await getCalendar(req.workspaceId!, new Date(from), new Date(to)),
    });
  } catch (error) {
    next(error);
  }
}
