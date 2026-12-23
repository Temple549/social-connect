import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { Publication } from '../models/Publication';
import { respond } from '../utils/respond';
import { toPublication } from '../utils/serializers';

export async function getContentPublicationsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const publications = await Publication.find({
      content: req.params.contentId,
      workspace: req.workspaceId,
    })
      .sort({ createdAt: 1 })
      .lean();
    respond(res, endpoints.listPublications, { data: publications.map(toPublication) });
  } catch (error) {
    next(error);
  }
}
