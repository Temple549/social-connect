import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { getContentPublicationsController } from '../controllers/publication.controller';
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

export default publicationRouter;
