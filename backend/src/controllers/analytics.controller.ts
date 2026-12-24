import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { listMetrics, summarizeMetrics } from '../services/analytics.service';
import { respond } from '../utils/respond';
import { toMetric, toMetricTotal } from '../utils/serializers';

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

export async function getMetricsSummaryController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { platform } = queryOf(req, endpoints.getMetricsSummary);
    const totals = await summarizeMetrics(new Types.ObjectId(req.workspaceId), platform);
    respond(res, endpoints.getMetricsSummary, { data: totals.map(toMetricTotal) });
  } catch (error) {
    next(error);
  }
}
