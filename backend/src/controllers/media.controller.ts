import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { log } from '../config/logger';
import { endpoints, StartVideoUploadInput } from '../contracts';
import { ValidationError } from '../errors';
import { deleteMediaAsset, uploadMediaBuffer } from '../services/cloudinary.service';
import {
  createMedia,
  deleteMedia,
  getMediaByContent,
  MediaReference,
  removeInstagramCopy,
  saveInstagramCopy,
} from '../services/media.service';
import { finishVideoUpload, startVideoUpload } from '../services/video-upload.service';
import { imageDimensions } from '../utils/image-dimensions';
import { matchesDeclaredMediaType } from '../utils/media-validation';
import { respond } from '../utils/respond';
import { toMedia } from '../utils/serializers';

export async function deleteMediaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await deleteMedia(
      new Types.ObjectId(req.params.contentId as string),
      new Types.ObjectId(req.params.mediaId as string),
      new Types.ObjectId(req.workspaceId)
    );
    respond(res, endpoints.deleteMedia, { data: { message: 'Media deleted successfully.' } });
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
    const media = await getMediaByContent(
      new Types.ObjectId(req.params.id as string),
      new Types.ObjectId(req.workspaceId)
    );
    respond(res, endpoints.listMedia, { data: media.map(toMedia) });
  } catch (error) {
    next(error);
  }
}

/**
 * Ownership comes from the token and route; file details come from the upload itself.
 * Nothing is taken from other form fields.
 */
export async function createMediaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file) {
      throw new ValidationError('A media file is required.');
    }
    if (!matchesDeclaredMediaType(req.file.buffer, req.file.mimetype)) {
      throw new ValidationError('Media file content does not match its declared type.');
    }

    const uploadedMedia = await uploadMediaBuffer({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      fileName: req.file.originalname,
    });

    let media;
    try {
      media = await createMedia({
        contentId: new Types.ObjectId(req.params.id as string),
        workspaceId: new Types.ObjectId(req.workspaceId),
        uploadedBy: new Types.ObjectId(req.userId),
        type: uploadedMedia.resourceType,
        url: uploadedMedia.secureUrl,
        publicId: uploadedMedia.publicId,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: uploadedMedia.size,
        ...imageDimensions(req.file.buffer, req.file.mimetype),
      });
    } catch (error) {
      try {
        await deleteMediaAsset(uploadedMedia.publicId, uploadedMedia.resourceType);
      } catch (cleanupError) {
        log.error('Failed to clean up Cloudinary asset after media creation failed', {
          publicId: uploadedMedia.publicId,
          error: cleanupError instanceof Error ? cleanupError.message : 'Unknown error',
        });
      }
      throw error;
    }

    respond(res, endpoints.uploadMedia, { data: toMedia(media) });
  } catch (error) {
    next(error);
  }
}

/** The video itself does not come here; see video-upload.service. */
export async function startVideoUploadController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { uploadId, expiresAt, ...permission } = await startVideoUpload(
      {
        contentId: new Types.ObjectId(req.params.id as string),
        workspaceId: new Types.ObjectId(req.workspaceId),
        userId: new Types.ObjectId(req.userId),
      },
      req.body as StartVideoUploadInput
    );
    respond(res, endpoints.startVideoUpload, {
      data: { ...permission, uploadId: uploadId.toString(), expiresAt: expiresAt.toISOString() },
    });
  } catch (error) {
    next(error);
  }
}

export async function finishVideoUploadController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const media = await finishVideoUpload({
      uploadId: new Types.ObjectId(req.params.uploadId as string),
      contentId: new Types.ObjectId(req.params.id as string),
      workspaceId: new Types.ObjectId(req.workspaceId),
    });
    respond(res, endpoints.finishVideoUpload, { data: toMedia(media) });
  } catch (error) {
    next(error);
  }
}

const referenceOf = (req: Request): MediaReference => ({
  contentId: new Types.ObjectId(req.params.contentId as string),
  mediaId: new Types.ObjectId(req.params.mediaId as string),
  workspaceId: new Types.ObjectId(req.workspaceId),
});

export async function saveInstagramCopyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file) {
      throw new ValidationError('A media file is required.');
    }
    const media = await saveInstagramCopy(referenceOf(req), {
      buffer: req.file.buffer,
      fileName: req.file.originalname,
    });
    respond(res, endpoints.saveInstagramCopy, { data: toMedia(media) });
  } catch (error) {
    next(error);
  }
}

export async function removeInstagramCopyController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const media = await removeInstagramCopy(referenceOf(req));
    respond(res, endpoints.removeInstagramCopy, { data: toMedia(media) });
  } catch (error) {
    next(error);
  }
}
