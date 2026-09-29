import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { replyToComment, syncFacebookComments, syncInstagramComments } from '../services/comment.service';

function sendCommentError(error: unknown, res: Response, next: NextFunction): void {
  if (typeof error !== 'object' || error === null || !('status' in error) || typeof error.status !== 'number') {
    next(error);
    return;
  }

  const status = error.status;
  if (status === 400 || status === 404 || status === 409) {
    res.status(status).json({ message: error instanceof Error ? error.message : 'Invalid comment request.' });
    return;
  }

  res.status(status >= 500 && status < 600 ? 502 : 500).json({
    message: 'Comment provider request failed.',
  });
}

export async function getCommentsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const contentId = req.params.id;
    if (typeof contentId !== 'string' || !Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const platform = req.query.platform;
    if (platform !== 'facebook' && platform !== 'instagram') {
      res.status(400).json({ message: 'platform=facebook or platform=instagram is required.' });
      return;
    }

    const syncComments = platform === 'facebook' ? syncFacebookComments : syncInstagramComments;
    const comments = await syncComments(
      new Types.ObjectId(contentId),
      new Types.ObjectId(req.workspaceId)
    );
    res.status(200).json(comments);
  } catch (error) {
    sendCommentError(error, res, next);
  }
}

export async function replyToCommentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const commentId = req.params.commentId;
    if (typeof commentId !== 'string' || !Types.ObjectId.isValid(commentId)) {
      res.status(400).json({ message: 'Valid comment ID is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const body = req.body as { message?: unknown } | undefined;
    if (typeof body?.message !== 'string') {
      res.status(400).json({ message: 'Reply message is required.' });
      return;
    }

    const reply = await replyToComment({
      commentId: new Types.ObjectId(commentId),
      workspaceId: new Types.ObjectId(req.workspaceId),
      message: body.message,
    });
    res.status(201).json(reply);
  } catch (error) {
    sendCommentError(error, res, next);
  }
}