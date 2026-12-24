import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { getContentPublicationsController, resolvePublicationController } from '../controllers/publication.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const publicationRouter = Router();

publicationRouter.get(
  '/content/:contentId/publications',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listPublications),
  getContentPublicationsController
);

publicationRouter.post(
  '/publications/:id/resolve',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.resolvePublication),
  resolvePublicationController
);

export default publicationRouter;
