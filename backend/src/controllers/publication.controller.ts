import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { Publication } from '../models/Publication';

export async function getContentPublicationsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawContentId = req.params.contentId;
    const contentId = Array.isArray(rawContentId) ? rawContentId[0] : rawContentId;

    if (!contentId || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const publications = await Publication.find({
      content: new Types.ObjectId(contentId),
      workspace: new Types.ObjectId(req.workspaceId),
    })
      .select('-encryptedToken')
      .sort({ createdAt: 1 })
      .lean();

    res.status(200).json(publications);
  } catch (error) {
    next(error);
  }
}
