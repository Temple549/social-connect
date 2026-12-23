import { Router } from 'express';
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

mediaRouter.delete('/:contentId/media/:mediaId', authenticate, requireWorkspace, deleteMediaController);
mediaRouter.get('/:id/media', authenticate, requireWorkspace, getMediaController);
mediaRouter.post('/:id/media', authenticate, requireWorkspace, uploadRateLimiter, uploadSingleMedia, createMediaController);

export default mediaRouter;