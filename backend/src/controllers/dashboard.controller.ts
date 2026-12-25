import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { getDashboard } from '../services/dashboard.service';
import { respond } from '../utils/respond';

export async function getDashboardController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    respond(res, endpoints.getDashboard, { data: await getDashboard(req.workspaceId!) });
  } catch (error) {
    next(error);
  }
}
