import { NextFunction, Request, Response } from 'express';
import {
  disconnectAdAccount,
  getAdAccountConnectionStatuses,
} from '../services/meta.service';

/**
 * GET /api/v1/ad-accounts
 * 
 * List all ad account connections for the authenticated workspace.
 */
export async function listAdAccountsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    const adAccounts = await getAdAccountConnectionStatuses(req.workspaceId);

    res.status(200).json({ adAccounts });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/ad-accounts/:id
 * 
 * Disconnect an ad account from the workspace.
 */
export async function disconnectAdAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    const rawAdAccountId = req.params.id;
    const adAccountId = Array.isArray(rawAdAccountId) ? rawAdAccountId[0] : rawAdAccountId;

    if (!adAccountId) {
      res.status(400).json({ message: 'Ad account ID is required.' });
      return;
    }

    await disconnectAdAccount(adAccountId, req.workspaceId);

    res.status(200).json({ message: 'Ad account disconnected successfully.' });
  } catch (error) {
    next(error);
  }
}
