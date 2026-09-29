import { NextFunction, Request, Response } from 'express';
import {
  createAdAccount,
  selectAdAccount,
} from '../services/meta.service';

/**
 * POST /api/v1/auth/meta/select-ad-account
 * 
 * Select and persist an ad account from the pending connection.
 */
export async function selectAdAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.userId || !req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const { connectionId, adAccountId } = req.body;

    if (!connectionId || typeof connectionId !== 'string') {
      res.status(400).json({ message: 'Connection ID is required.' });
      return;
    }

    if (!adAccountId || typeof adAccountId !== 'string') {
      res.status(400).json({ message: 'Ad account ID is required.' });
      return;
    }

    // Select the ad account and verify it exists
    const selectedAdAccount = await selectAdAccount(
      connectionId,
      req.userId,
      req.workspaceId,
      adAccountId
    );

    // Persist the ad account to the workspace
    const createdAdAccount = await createAdAccount(
      req.workspaceId,
      selectedAdAccount
    );

    res.status(201).json({
      message: 'Ad account connected successfully.',
      adAccount: {
        id: createdAdAccount.id,
        adAccountId: createdAdAccount.adAccountId,
        accountName: createdAdAccount.accountName,
        platform: createdAdAccount.platform,
        status: createdAdAccount.status,
        tokenExpiresAt: createdAdAccount.tokenExpiresAt,
        createdAt: createdAdAccount.createdAt,
        updatedAt: createdAdAccount.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}
