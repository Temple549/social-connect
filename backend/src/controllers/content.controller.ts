import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  CreateContentInput,
  endpoints,
  MoveContentInput,
  ScheduleContentInput,
  UpdateContentInput,
} from '../contracts';
import { NotFoundError } from '../errors';
import { queryOf } from '../middleware/validation.middleware';
import {
  createContent,
  deleteContent,
  getContentById,
  getContentsByWorkspace,
  moveContent,
  scheduleContent,
  unscheduleContent,
  updateContentCaption,
} from '../services/content.service';
import { respond } from '../utils/respond';
import { toContent } from '../utils/serializers';

const contentNotFound = () => new NotFoundError('Content not found in this workspace.', 'Content');

export async function createContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const content = await createContent(req.body as CreateContentInput, {
      userId: req.userId!,
      workspaceId: req.workspaceId!,
    });
    respond(res, endpoints.createContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function getContentsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { status, ...page } = queryOf(req, endpoints.listContent);
    const { items, pagination } = await getContentsByWorkspace(
      new Types.ObjectId(req.workspaceId),
      page,
      status
    );
    respond(res, endpoints.listContent, { data: items.map(toContent), pagination });
  } catch (error) {
    next(error);
  }
}

export async function getContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const content = await getContentById(req.params.id as string, req.workspaceId!);
    if (!content) {
      throw contentNotFound();
    }
    respond(res, endpoints.getContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function updateContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { caption } = req.body as UpdateContentInput;
    const content = await updateContentCaption(req.params.id as string, req.workspaceId!, caption);
    if (!content) {
      throw contentNotFound();
    }
    respond(res, endpoints.updateContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function scheduleContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { scheduledAt, targets } = req.body as ScheduleContentInput;
    const content = await scheduleContent(
      req.params.id as string,
      req.workspaceId!,
      scheduledAt,
      targets.map((target) => ({
        platform: target.platform,
        socialAccountId: new Types.ObjectId(target.socialAccountId),
        asReel: target.asReel ?? false,
      }))
    );
    respond(res, endpoints.scheduleContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function moveContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { scheduledAt, expectedAt } = req.body as MoveContentInput;
    const content = await moveContent(req.params.id as string, req.workspaceId!, scheduledAt, expectedAt);
    respond(res, endpoints.moveContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function unscheduleContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const content = await unscheduleContent(req.params.id as string, req.workspaceId!);
    respond(res, endpoints.unscheduleContent, { data: toContent(content) });
  } catch (error) {
    next(error);
  }
}

export async function deleteContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await deleteContent(req.params.id as string, req.workspaceId!);
    respond(res, endpoints.deleteContent, { data: { message: 'Post deleted.' } });
  } catch (error) {
    next(error);
  }
}
