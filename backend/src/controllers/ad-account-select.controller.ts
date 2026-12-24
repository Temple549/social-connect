import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { endpoints, selectAdAccountSchema } from '../contracts';
import { createAdAccount, selectAdAccount } from '../services/meta.service';
import { respond } from '../utils/respond';
import { toAdAccount } from '../utils/serializers';

export async function selectAdAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { connectionId, adAccountId } = req.body as z.infer<typeof selectAdAccountSchema>;
    const selected = await selectAdAccount(connectionId, req.userId!, req.workspaceId!, adAccountId);
    const account = await createAdAccount(req.workspaceId!, selected);
    respond(res, endpoints.selectAdAccount, { data: toAdAccount(account) });
  } catch (error) {
    next(error);
  }
}
