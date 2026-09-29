import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { disconnectSocialAccount } from '../services/meta.service';

export async function disconnectMetaAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const accountId = req.params.accountId;
    const workspaceId = req.workspaceId;

    if (!workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    if (typeof accountId !== 'string' || !Types.ObjectId.isValid(accountId)) {
      res.status(400).json({ message: 'Valid social account ID is required.' });
      return;
    }

    await disconnectSocialAccount(accountId, workspaceId);
    res.status(200).json({ message: 'Social account disconnected successfully.' });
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
