import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { listMetrics } from '../services/analytics.service';

export async function listMetricsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const platform = req.query.platform;
    if (platform !== undefined && platform !== 'facebook' && platform !== 'instagram') {
      res.status(400).json({ message: 'platform must be facebook or instagram.' });
      return;
    }

    const contentId = req.query.contentId;
    if (contentId !== undefined && (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId))) {
      res.status(400).json({ message: 'contentId must be a valid content ID.' });
      return;
    }

    const metrics = await listMetrics({
      workspaceId: new Types.ObjectId(req.workspaceId),
      platform: platform as 'facebook' | 'instagram' | undefined,
      contentId: typeof contentId === 'string' ? new Types.ObjectId(contentId) : undefined,
    });
    res.status(200).json(metrics);
  } catch (error) {
    next(error);
  }
}