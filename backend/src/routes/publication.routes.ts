import { Router } from 'express';
import { getContentPublicationsController } from '../controllers/publication.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const publicationRouter = Router();

publicationRouter.get(
  '/content/:contentId/publications',
  authenticate,
  requireWorkspace,
  getContentPublicationsController
);

export default publicationRouter;
