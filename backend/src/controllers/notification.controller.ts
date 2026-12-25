import { NextFunction, Request, Response } from 'express';
import { endpoints, SeenNotificationsInput } from '../contracts';
import { getNotifications, markNotificationsSeen } from '../services/notification.service';
import { respond } from '../utils/respond';

export async function getNotificationsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    respond(res, endpoints.getNotifications, { data: await getNotifications(req.workspaceId!, req.userId!) });
  } catch (error) {
    next(error);
  }
}

export async function markNotificationsSeenController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { upTo } = req.body as SeenNotificationsInput;
    await markNotificationsSeen(req.userId!, new Date(upTo));
    respond(res, endpoints.markNotificationsSeen, { data: await getNotifications(req.workspaceId!, req.userId!) });
  } catch (error) {
    next(error);
  }
}
