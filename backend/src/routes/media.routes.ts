import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
	createMediaController,
	deleteMediaController,
	finishVideoUploadController,
	getMediaController,
	removeInstagramCopyController,
	saveInstagramCopyController,
	startVideoUploadController,
} from '../controllers/media.controller';
import { authenticate } from '../middleware/auth.middleware';
import { uploadRateLimiter } from '../middleware/rate-limit.middleware';
import { uploadSingleMedia } from '../middleware/upload.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const mediaRouter = Router();

mediaRouter.delete(
  '/:contentId/media/:mediaId',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.deleteMedia),
  deleteMediaController
);
mediaRouter.get(
  '/:id/media',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listMedia),
  getMediaController
);
mediaRouter.post(
  '/:id/media',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.uploadMedia),
  uploadRateLimiter,
  uploadSingleMedia,
  createMediaController
);

mediaRouter.post(
  '/:id/media/video',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.startVideoUpload),
  uploadRateLimiter,
  startVideoUploadController
);
mediaRouter.post(
  '/:id/media/video/:uploadId/done',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.finishVideoUpload),
  finishVideoUploadController
);

mediaRouter.put(
  '/:contentId/media/:mediaId/instagram',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.saveInstagramCopy),
  uploadRateLimiter,
  uploadSingleMedia,
  saveInstagramCopyController
);
mediaRouter.delete(
  '/:contentId/media/:mediaId/instagram',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.removeInstagramCopy),
  removeInstagramCopyController
);

export default mediaRouter;
