import { NextFunction, Request, Response } from 'express';
import {
  buildMetaAuthorizationUrl,
  createMetaOAuthState,
} from '../services/meta.service';

export const META_OAUTH_PERMISSIONS = [
  'pages_show_list',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_comments',
] as const;

export const META_ADS_OAUTH_PERMISSIONS = ['ads_read'] as const;

export async function connectMetaController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.userId || !req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const state = await createMetaOAuthState(req.userId, req.workspaceId, 'social');
    const authorizationUrl = buildMetaAuthorizationUrl(
      state,
      [...META_OAUTH_PERMISSIONS]
    );

    res.status(200).json({ url: authorizationUrl });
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
    if (!req.userId || !req.workspaceId) {
      res.status(401).json({ message: 'Authentication and workspace are required.' });
      return;
    }

    const state = await createMetaOAuthState(req.userId, req.workspaceId, 'ads');
    const authorizationUrl = buildMetaAuthorizationUrl(
      state,
      [...META_ADS_OAUTH_PERMISSIONS]
    );

    res.status(200).json({ url: authorizationUrl });
  } catch (error) {
    next(error);
  }
}
