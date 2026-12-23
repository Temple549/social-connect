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

async function handleSocialMetaCallback(oauthState: { userId: string; workspaceId: string }, userToken: { accessToken: string }) {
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

  let adAccounts: Array<{ id: string; name: string; accountId: string }> = [];
  try {
    adAccounts = await getAdAccounts(userToken.accessToken);
  } catch (adAccountError) {
    console.warn('Ad account discovery failed or no permission:', adAccountError);
  }

  const connectionId = await createPendingMetaConnection(
    oauthState.userId,
    oauthState.workspaceId,
    userToken.accessToken,
    pendingPages
  );

  return {
    message: 'Meta accounts discovered. Select an account to continue.',
    connectionId,
    pages: pendingPages,
    adAccounts,
  };
}

async function handleAdsMetaCallback(oauthState: { userId: string; workspaceId: string }, userToken: { accessToken: string }) {
  let adAccounts: Array<{ id: string; name: string; accountId: string }> = [];
  try {
    adAccounts = await getAdAccounts(userToken.accessToken);
  } catch (adAccountError) {
    console.warn('Ad account discovery failed or no permission:', adAccountError);
  }

  const connectionId = await createPendingMetaConnection(
    oauthState.userId,
    oauthState.workspaceId,
    userToken.accessToken,
    []
  );

  return {
    message: 'Meta ad accounts discovered. Select an ad account to continue.',
    connectionId,
    pages: [],
    adAccounts,
  };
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
    const callbackPayload =
      oauthState.purpose === 'ads'
        ? await handleAdsMetaCallback(oauthState, userToken)
        : await handleSocialMetaCallback(oauthState, userToken);

    res.status(200).json(callbackPayload);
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
