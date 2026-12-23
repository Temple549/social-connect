import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import { getCommentsController, replyToCommentController } from '../controllers/comment.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const commentRouter = Router();

commentRouter.get(
  '/:id/comments',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listComments),
  getCommentsController
);
commentRouter.post(
  '/:id/comments/:commentId/replies',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.replyToComment),
  replyToCommentController
);

export default commentRouter;
