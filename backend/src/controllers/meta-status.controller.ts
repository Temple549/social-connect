import { NextFunction, Request, Response } from 'express';
import { getMetaConnectionStatuses } from '../services/meta.service';

export async function getMetaConnectionStatusController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const accounts = await getMetaConnectionStatuses(req.workspaceId);
    res.status(200).json(accounts);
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
