import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { disconnectAdAccount, getAdAccountConnectionStatuses } from '../services/meta.service';
import { respond } from '../utils/respond';
import { toAdAccount } from '../utils/serializers';

export async function listAdAccountsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const accounts = await getAdAccountConnectionStatuses(req.workspaceId!);
    respond(res, endpoints.listAdAccounts, { data: accounts.map(toAdAccount) });
  } catch (error) {
    next(error);
  }
}

export async function disconnectAdAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await disconnectAdAccount(req.params.id as string, req.workspaceId!);
    respond(res, endpoints.disconnectAdAccount, {
      data: { message: 'Ad account disconnected successfully.' },
    });
  } catch (error) {
    next(error);
  }
}
