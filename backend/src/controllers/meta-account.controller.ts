import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { endpoints, selectAccountSchema } from '../contracts';
import { createSocialAccount, selectMetaAccount } from '../services/meta.service';
import { respond } from '../utils/respond';
import { toSocialAccount } from '../utils/serializers';

export async function selectMetaAccountController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { connectionId, pageId, platform } = req.body as z.infer<typeof selectAccountSchema>;
    const selected = await selectMetaAccount(
      connectionId,
      req.userId!,
      req.workspaceId!,
      pageId,
      platform
    );
    const account = await createSocialAccount(req.workspaceId!, selected);
    respond(res, endpoints.selectSocialAccount, { data: toSocialAccount(account) });
  } catch (error) {
    next(error);
  }
}
