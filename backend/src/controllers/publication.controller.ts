import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { endpoints, resolvePublicationSchema } from '../contracts';
import { ConflictError, NotFoundError } from '../errors';
import { Publication } from '../models/Publication';
import { PublicationService } from '../services/PublicationService';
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

export async function resolvePublicationController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = req.params.id as string;
    const { outcome } = req.body as z.infer<typeof resolvePublicationSchema>;
    const publication = await PublicationService.resolveReview(id, req.workspaceId!, outcome);
    if (!publication) {
      throw (await Publication.exists({ _id: id, workspace: req.workspaceId }))
        ? new ConflictError('This publication does not need review.')
        : new NotFoundError('Publication not found in this workspace.', 'Publication');
    }
    await PublicationService.syncContentStatus(publication.content, publication.workspace);
    respond(res, endpoints.resolvePublication, { data: toPublication(publication) });
  } catch (error) {
    next(error);
  }
}
