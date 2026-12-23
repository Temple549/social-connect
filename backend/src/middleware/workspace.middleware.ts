import { NextFunction, Request, Response } from 'express';
import { Workspace } from '../models/Workspace';
import { log } from '../config/logger';
import { redactUrl } from '../utils/redact-url';
import { AuthenticationError, AuthorizationError, NotFoundError } from '../errors';

declare global {
  namespace Express {
    interface Request {
      workspaceId?: string;
    }
  }
}

export async function requireWorkspace(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.userId) {
    next(new AuthenticationError('Authentication is required.'));
    return;
  }

  try {
    const workspace = await Workspace.findOne({ owner: req.userId });

    if (!workspace) {
      log.warn('No workspace found for authenticated user', { userId: req.userId });
      next(new NotFoundError('No workspace found for this account.', 'Workspace'));
      return;
    }

    if (workspace.status !== 'active') {
      log.warn('Inactive workspace access attempt', { 
        userId: req.userId,
        workspaceId: workspace._id.toString(),
        workspaceStatus: workspace.status 
      });
      next(new AuthorizationError('This workspace is not active.'));
      return;
    }

    req.workspaceId = workspace._id.toString();
    
    // Log workspace context establishment for security auditing
    log.debug('Workspace context established', {
      userId: req.userId,
      workspaceId: req.workspaceId,
      url: redactUrl(req.originalUrl),
      method: req.method
    });
    
    next();
  } catch (error) {
    next(error);
  }
}
