import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { getMetaConnectionStatuses } from '../services/meta.service';
import { respond } from '../utils/respond';
import { toSocialAccount } from '../utils/serializers';

export async function getMetaConnectionStatusController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const accounts = await getMetaConnectionStatuses(req.workspaceId!);
    respond(res, endpoints.listSocialAccounts, { data: accounts.map(toSocialAccount) });
  } catch (error) {
    next(error);
  }
}
