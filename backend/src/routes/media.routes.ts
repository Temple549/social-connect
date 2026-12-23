import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
	createMediaController,
	deleteMediaController,
	getMediaController,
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

export default mediaRouter;
