import { NextFunction, Request, Response } from 'express';
import { Workspace } from '../models/Workspace';
import { log } from '../config/logger';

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
      log.warn('No workspace found for authenticated user', { userId: req.userId });
      res.status(404).json({ message: 'No workspace found for this account.' });
      return;
    }

    if (workspace.status !== 'active') {
      log.warn('Inactive workspace access attempt', { 
        userId: req.userId,
        workspaceId: workspace._id.toString(),
        workspaceStatus: workspace.status 
      });
      res.status(403).json({ message: 'This workspace is not active.' });
      return;
    }

    req.workspaceId = workspace._id.toString();
    
    // Log workspace context establishment for security auditing
    log.debug('Workspace context established', {
      userId: req.userId,
      workspaceId: req.workspaceId,
      url: req.originalUrl,
      method: req.method
    });
    
    next();
  } catch (error) {
    next(error);
  }
}
