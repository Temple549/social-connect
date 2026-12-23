import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { listMetrics } from '../services/analytics.service';
import { respond } from '../utils/respond';
import { toMetric } from '../utils/serializers';

export async function listMetricsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { platform, contentId, ...page } = queryOf(req, endpoints.listMetrics);
    const { items, pagination } = await listMetrics(
      {
        workspaceId: new Types.ObjectId(req.workspaceId),
        platform,
        contentId: contentId ? new Types.ObjectId(contentId) : undefined,
      },
      page
    );
    respond(res, endpoints.listMetrics, { data: items.map(toMetric), pagination });
  } catch (error) {
    next(error);
  }
}
