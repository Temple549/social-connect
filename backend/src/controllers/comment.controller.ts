import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { listComments, replyToComment } from '../services/comment.service';
import { respond } from '../utils/respond';
import { toComment, toCommentReply } from '../utils/serializers';

export async function getCommentsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { platform, ...page } = queryOf(req, endpoints.listComments);
    const { items, pagination } = await listComments(
      new Types.ObjectId(req.params.id as string),
      new Types.ObjectId(req.workspaceId),
      platform,
      page
    );
    respond(res, endpoints.listComments, { data: items.map(toComment), pagination });
  } catch (error) {
    next(error);
  }
}

export async function replyToCommentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { message } = req.body as { message: string };
    const reply = await replyToComment({
      contentId: new Types.ObjectId(req.params.id as string),
      commentId: new Types.ObjectId(req.params.commentId as string),
      workspaceId: new Types.ObjectId(req.workspaceId),
      message,
    });
    respond(res, endpoints.replyToComment, { data: toCommentReply(reply) });
  } catch (error) {
    next(error);
  }
}
