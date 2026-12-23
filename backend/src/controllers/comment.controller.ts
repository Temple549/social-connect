import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { replyToComment, syncFacebookComments, syncInstagramComments } from '../services/comment.service';
import { pageOfArray } from '../utils/pagination';
import { respond } from '../utils/respond';
import { toComment } from '../utils/serializers';

export async function getCommentsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { platform, ...page } = queryOf(req, endpoints.listComments);
    const syncComments = platform === 'facebook' ? syncFacebookComments : syncInstagramComments;
    const comments = await syncComments(
      new Types.ObjectId(req.params.id as string),
      new Types.ObjectId(req.workspaceId)
    );
    const { items, pagination } = pageOfArray(comments, page);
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
      commentId: new Types.ObjectId(req.params.commentId as string),
      workspaceId: new Types.ObjectId(req.workspaceId),
      message,
    });
    respond(res, endpoints.replyToComment, { data: toComment(reply) });
  } catch (error) {
    next(error);
  }
}
