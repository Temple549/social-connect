import { NextFunction, Request, Response } from 'express';
import {
  createPendingMetaConnection,
  exchangeCodeForUserToken,
  getAdAccounts,
  getInstagramAccountFromPage,
  getManagedPages,
  verifyMetaOAuthState,
} from '../services/meta.service';

function getQueryString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export async function metaCallbackController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const error = getQueryString(req.query.error);
  const errorDescription = getQueryString(req.query.error_description);

  if (error) {
    console.warn('Meta authorization was denied.');
    res.status(400).json({
      message: 'Meta authorization was not completed.',
    });
    return;
  }

  const code = getQueryString(req.query.code);
  const state = getQueryString(req.query.state);

  if (!code || !state) {
    res.status(400).json({ message: 'Meta callback requires code and state.' });
    return;
  }

  try {
    const oauthState = await verifyMetaOAuthState(state);
    const userToken = await exchangeCodeForUserToken(code);
    
    // Discover Pages and Instagram accounts
    const pages = await getManagedPages(userToken.accessToken);
    const discoveredPages = await Promise.allSettled(
      pages.map(async (page) => ({
        pageId: page.id,
        pageName: page.name,
        tasks: page.tasks,
        pageAccessToken: page.accessToken,
        instagramAccount: await getInstagramAccountFromPage(page),
      }))
    );
    const resolvedPages = discoveredPages.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      }

      console.error('Meta Instagram account discovery failed for Page:', {
        pageId: pages[index].id,
        error: result.reason,
      });
      return {
        pageId: pages[index].id,
        pageName: pages[index].name,
        tasks: pages[index].tasks,
        pageAccessToken: pages[index].accessToken,
        instagramAccount: null,
      };
    });
    const pendingPages = resolvedPages.map(({ pageAccessToken, ...page }) => page);
    
    // Discover ad accounts (if ads_read was granted)
    let adAccounts: Array<{ id: string; name: string; accountId: string }> = [];
    try {
      adAccounts = await getAdAccounts(userToken.accessToken);
    } catch (adAccountError) {
      // ads_read permission might not have been granted or account has no ad accounts
      console.warn('Ad account discovery failed or no permission:', adAccountError);
    }
    
    const connectionId = await createPendingMetaConnection(
      oauthState.userId,
      oauthState.workspaceId,
      userToken.accessToken,
      pendingPages
    );

    res.status(200).json({
      message: 'Meta accounts discovered. Select an account to continue.',
      connectionId,
      pages: pendingPages,
      adAccounts,
    });
  } catch (callbackError) {
    const status =
      typeof callbackError === 'object' &&
      callbackError !== null &&
      'status' in callbackError &&
      typeof callbackError.status === 'number'
        ? callbackError.status
        : undefined;

    console.error('Meta OAuth callback failed.', { status: status ?? 500 });

    if (status) {
      res.status(status).json({ message: 'Meta connection could not be completed.' });
      return;
    }

    next(callbackError);
  }
}
