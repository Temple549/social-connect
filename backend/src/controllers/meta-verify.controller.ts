import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { verifySocialAccount } from '../services/meta.service';
import { respond } from '../utils/respond';
import { toSocialAccount } from '../utils/serializers';

export async function verifySocialAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const account = await verifySocialAccount(req.params.accountId as string, req.workspaceId!);
    respond(res, endpoints.verifySocialAccount, { data: toSocialAccount(account) });
  } catch (error) {
    next(error);
  }
}
