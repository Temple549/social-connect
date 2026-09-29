import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  createContent,
  CreateContentInput,
  getContentsByWorkspace,
  getContentById,
  scheduleContent,
  ScheduleTarget,
  updateContentCaption,
} from '../services/content.service';

const ISO_8601_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export async function createContentController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const contentData = req.body as Partial<CreateContentInput> | undefined;

    if (contentData?.caption !== undefined && typeof contentData.caption !== 'string') {
      res.status(400).json({ message: 'Caption must be a string.' });
      return;
    }

    // These values are established by authenticate and requireWorkspace, never by the body.
    if (!req.userId || !req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const content = await createContent(contentData ?? {}, {
      userId: req.userId,
      workspaceId: req.workspaceId,
    });

    // Transform to match frontend Content contract (convert ObjectIds to strings)
    res.status(201).json({
      id: content._id.toString(),
      workspace: content.workspace.toString(),
      createdBy: content.createdBy.toString(),
      caption: content.caption,
      status: content.status,
      scheduledAt: content.scheduledAt?.toISOString(),
      createdAt: content.createdAt.toISOString(),
      updatedAt: content.updatedAt.toISOString(),
    });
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
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const content = await getContentsByWorkspace(new Types.ObjectId(req.workspaceId));
    res.status(200).json(content);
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
    const rawContentId = req.params.id;
    const contentId = Array.isArray(rawContentId) ? rawContentId[0] : rawContentId;

    if (!contentId) {
      res.status(400).json({ message: 'Content ID is required.' });
      return;
    }

    if (!Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const content = await getContentById(contentId, req.workspaceId);

    if (!content) {
      res.status(404).json({ message: 'Content not found in this workspace.' });
      return;
    }

    // Transform to match frontend Content contract (convert ObjectIds to strings)
    res.status(200).json({
      id: content._id.toString(),
      workspace: content.workspace.toString(),
      createdBy: content.createdBy.toString(),
      caption: content.caption,
      status: content.status,
      scheduledAt: content.scheduledAt?.toISOString(),
      createdAt: content.createdAt.toISOString(),
      updatedAt: content.updatedAt.toISOString(),
    });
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
    const rawContentId = req.params.id;
    const contentId = Array.isArray(rawContentId) ? rawContentId[0] : rawContentId;

    if (!contentId) {
      res.status(400).json({ message: 'Content ID is required.' });
      return;
    }

    if (!Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    const contentData = req.body as Partial<{ caption?: string }> | undefined;

    if (contentData?.caption !== undefined && typeof contentData.caption !== 'string') {
      res.status(400).json({ message: 'Caption must be a string.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const updatedContent = await updateContentCaption(contentId, req.workspaceId, contentData?.caption);

    if (!updatedContent) {
      res.status(404).json({ message: 'Content not found in this workspace.' });
      return;
    }

    // Transform to match frontend Content contract (convert ObjectIds to strings)
    res.status(200).json({
      id: updatedContent._id.toString(),
      workspace: updatedContent.workspace.toString(),
      createdBy: updatedContent.createdBy.toString(),
      caption: updatedContent.caption,
      status: updatedContent.status,
      scheduledAt: updatedContent.scheduledAt?.toISOString(),
      createdAt: updatedContent.createdAt.toISOString(),
      updatedAt: updatedContent.updatedAt.toISOString(),
    });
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
    const rawContentId = req.params.id;
    const contentId = Array.isArray(rawContentId) ? rawContentId[0] : rawContentId;

    if (!contentId) {
      res.status(400).json({ message: 'Content ID is required.' });
      return;
    }

    if (!Types.ObjectId.isValid(contentId)) {
      res.status(400).json({ message: 'Valid content ID is required.' });
      return;
    }

    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace is required.' });
      return;
    }

    const requestBody = req.body as Partial<{ scheduledAt?: unknown; targets?: unknown }> | undefined;

    if (
      requestBody?.scheduledAt === undefined ||
      typeof requestBody.scheduledAt !== 'string' ||
      !ISO_8601_TIMESTAMP_PATTERN.test(requestBody.scheduledAt) ||
      Number.isNaN(new Date(requestBody.scheduledAt).getTime())
    ) {
      res.status(400).json({
        message: 'scheduledAt is required and must be an ISO 8601 timestamp.',
      });
      return;
    }

    if (!Array.isArray(requestBody?.targets) || requestBody.targets.length < 1 || requestBody.targets.length > 2) {
      res.status(400).json({ message: 'targets must contain one or two publication targets.' });
      return;
    }

    const targets: ScheduleTarget[] = [];
    for (const target of requestBody.targets) {
      if (
        typeof target !== 'object' ||
        target === null ||
        !('platform' in target) ||
        !('socialAccountId' in target) ||
        (target.platform !== 'facebook' && target.platform !== 'instagram') ||
        typeof target.socialAccountId !== 'string' ||
        !Types.ObjectId.isValid(target.socialAccountId)
      ) {
        res.status(400).json({ message: 'Each target must include a valid platform and socialAccountId.' });
        return;
      }

      targets.push({
        platform: target.platform,
        socialAccountId: new Types.ObjectId(target.socialAccountId),
      });
    }

    try {
      const scheduledContent = await scheduleContent(contentId, req.workspaceId, requestBody.scheduledAt, targets);
      
      // Transform to match frontend Content contract (convert ObjectIds to strings)
      res.status(200).json({
        id: scheduledContent._id.toString(),
        workspace: scheduledContent.workspace.toString(),
        createdBy: scheduledContent.createdBy.toString(),
        caption: scheduledContent.caption,
        status: scheduledContent.status,
        scheduledAt: scheduledContent.scheduledAt?.toISOString(),
        createdAt: scheduledContent.createdAt.toISOString(),
        updatedAt: scheduledContent.updatedAt.toISOString(),
      });
    } catch (error) {
      const err = error as Error & { status?: number };

      if (err.status === 404) {
        res.status(404).json({ message: 'Content not found in this workspace.' });
        return;
      }

      if (err.status === 409) {
        res.status(409).json({ message: 'Content must be a draft before scheduling.' });
        return;
      }

      if (err.status === 400) {
        res.status(400).json({ message: err.message || 'Invalid scheduling data.' });
        return;
      }

      next(error);
    }
  } catch (error) {
    next(error);
  }
}
