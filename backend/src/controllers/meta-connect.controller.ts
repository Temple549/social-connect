import { NextFunction, Request, Response } from 'express';
import env from '../config/env';
import { endpoints } from '../contracts';
import {
  buildMetaAuthorizationUrl,
  createMetaOAuthState,
} from '../services/meta.service';
import { META_ADS_OAUTH_PERMISSIONS, META_OAUTH_PERMISSIONS } from '../services/meta-permissions';
import { queryOf } from '../middleware/validation.middleware';
import { respond } from '../utils/respond';

export async function connectMetaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const state = await createMetaOAuthState(req.userId!, req.workspaceId!, 'social');
    const authorizationUrl = buildMetaAuthorizationUrl(
      state,
      META_OAUTH_PERMISSIONS,
      {
        rerequest: queryOf(req, endpoints.connectMeta).rerequest === 'true',
        configId: env.META_LOGIN_CONFIG_ID,
      }
    );

    respond(res, endpoints.connectMeta, { data: { url: authorizationUrl } });
  } catch (error) {
    next(error);
  }
}

export async function connectMetaAdsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const state = await createMetaOAuthState(req.userId!, req.workspaceId!, 'ads');
    const authorizationUrl = buildMetaAuthorizationUrl(
      state,
      META_ADS_OAUTH_PERMISSIONS
    );

    respond(res, endpoints.connectMetaAds, { data: { url: authorizationUrl } });
  } catch (error) {
    next(error);
  }
}
