import { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { deleteMediaAsset, uploadMediaBuffer } from '../services/cloudinary.service';
import { createMedia, deleteMedia, getMediaByContent } from '../services/media.service';
import { matchesDeclaredMediaType } from '../utils/media-validation';

export async function deleteMediaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const contentId = req.params.contentId;
    const mediaId = req.params.mediaId;
    const workspaceId = req.workspaceId;

    if (!workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    if (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (typeof mediaId !== 'string' || !Types.ObjectId.isValid(mediaId)) {
      res.status(400).json({ message: 'Valid media ID is required.' });
      return;
    }

    await deleteMedia(
      new Types.ObjectId(contentId),
      new Types.ObjectId(mediaId),
      new Types.ObjectId(workspaceId)
    );

    res.status(200).json({ message: 'Media deleted successfully.' });
  } catch (error) {
    next(error);
  }
}

export async function getMediaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const contentId = req.params.id;
    const workspaceId = req.workspaceId;

    if (!workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    if (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    const media = await getMediaByContent(
      new Types.ObjectId(contentId),
      new Types.ObjectId(workspaceId)
    );

    res.status(200).json(media);
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/content/:id/media
 * 
 * Create a Media document linked to Content.
 * 
 * Security-sensitive values are extracted from:
 * - req.params.id → contentId
 * - req.workspaceId → workspaceId (set by requireWorkspace middleware)
 * - req.userId → uploadedBy (set by authenticate middleware)
 * 
 * Uploaded file metadata comes from Multer and Cloudinary, not the request body.
 */
export async function createMediaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Extract security-sensitive values from request context
    const contentId = req.params.id;
    const workspaceId = req.workspaceId;
    const uploadedBy = req.userId;

    // Validate that middleware set the required auth/workspace context
    if (!workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    if (!uploadedBy) {
      res.status(401).json({ message: 'Authentication required.' });
      return;
    }

    // Validate contentId from route params
    if (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ message: 'A media file is required.' });
      return;
    }

    if (!matchesDeclaredMediaType(req.file.buffer, req.file.mimetype)) {
      res.status(400).json({ message: 'Media file content does not match its declared type.' });
      return;
    }

    const uploadedMedia = await uploadMediaBuffer({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      fileName: req.file.originalname,
    });

    let result;
    try {
      result = await createMedia({
        contentId: new Types.ObjectId(contentId),
        workspaceId: new Types.ObjectId(workspaceId),
        uploadedBy: new Types.ObjectId(uploadedBy),
        type: uploadedMedia.resourceType,
        url: uploadedMedia.secureUrl,
        publicId: uploadedMedia.publicId,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: uploadedMedia.size,
      });
    } catch (error) {
      try {
        await deleteMediaAsset(uploadedMedia.publicId, uploadedMedia.resourceType);
      } catch (cleanupError) {
        console.error('Failed to clean up Cloudinary asset after media creation failed:', cleanupError);
      }

      throw error;
    }

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}
