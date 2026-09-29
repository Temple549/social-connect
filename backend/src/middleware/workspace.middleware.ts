import { NextFunction, Request, Response } from 'express';
import { Workspace } from '../models/Workspace';

declare global {
  namespace Express {
    interface Request {
      workspaceId?: string;
    }
  }
}

export async function requireWorkspace(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.userId) {
    res.status(401).json({ message: 'Authentication is required.' });
    return;
  }

  try {
    const workspace = await Workspace.findOne({ owner: req.userId });

    if (!workspace) {
      res.status(404).json({ message: 'No workspace found for this account.' });
      return;
    }

    if (workspace.status !== 'active') {
      res.status(403).json({ message: 'This workspace is not active.' });
      return;
    }

    req.workspaceId = workspace._id.toString();
    next();
  } catch (error) {
    next(error);
  }
}
