import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { syncPublicationInsights } from '../services/insights.service';
import { respond } from '../utils/respond';
import { toMetric } from '../utils/serializers';

export async function getInsightsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const metrics = await syncPublicationInsights(
      new Types.ObjectId(req.params.id as string),
      new Types.ObjectId(req.workspaceId),
      queryOf(req, endpoints.getContentInsights).platform
    );
    respond(res, endpoints.getContentInsights, { data: metrics.map(toMetric) });
  } catch (error) {
    next(error);
  }
}
