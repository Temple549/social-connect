import { NextFunction, Request, Response } from 'express';
import {
  createSocialAccount,
  selectMetaAccount,
} from '../services/meta.service';

type MetaAccountSelectionBody = {
  connectionId?: unknown;
  pageId?: unknown;
  platform?: unknown;
};

export async function selectMetaAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.userId || !req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const body = req.body as MetaAccountSelectionBody | undefined;
    if (
      typeof body?.connectionId !== 'string' ||
      typeof body.pageId !== 'string' ||
      (body.platform !== 'facebook' && body.platform !== 'instagram')
    ) {
      res.status(400).json({
        message: 'connectionId, pageId, and a valid platform are required.',
      });
      return;
    }

    const selectedAccount = await selectMetaAccount(
      body.connectionId,
      req.userId,
      req.workspaceId,
      body.pageId,
      body.platform
    );
    const socialAccount = await createSocialAccount(req.workspaceId, selectedAccount);

    res.status(201).json(socialAccount);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      typeof error.status === 'number'
    ) {
      const serviceError = error as Error & { status: number };
      res.status(serviceError.status).json({ message: serviceError.message });
      return;
    }

    next(error);
  }
}