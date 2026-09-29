import { Router } from 'express';
import { getCommentsController, replyToCommentController } from '../controllers/comment.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const commentRouter = Router();

commentRouter.get('/:id/comments', authenticate, requireWorkspace, getCommentsController);
commentRouter.post('/:id/comments/:commentId/replies', authenticate, requireWorkspace, replyToCommentController);

export default commentRouter;