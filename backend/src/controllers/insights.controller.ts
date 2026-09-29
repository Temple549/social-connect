import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { syncPublicationInsights } from '../services/insights.service';

export async function getInsightsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const contentId = req.params.id;
    const platform = req.query.platform;
    if (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (platform !== 'facebook' && platform !== 'instagram') {
      res.status(400).json({ message: 'platform=facebook or platform=instagram is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const metrics = await syncPublicationInsights(
      new Types.ObjectId(contentId),
      new Types.ObjectId(req.workspaceId),
      platform
    );
    res.status(200).json(metrics);
  } catch (error) {
    next(error);
  }
}