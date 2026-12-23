import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { disconnectSocialAccount } from '../services/meta.service';
import { respond } from '../utils/respond';

export async function disconnectMetaAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await disconnectSocialAccount(req.params.accountId as string, req.workspaceId!);
    respond(res, endpoints.disconnectSocialAccount, {
      data: { message: 'Social account disconnected successfully.' },
    });
  } catch (error) {
    next(error);
  }
}
