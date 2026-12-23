import { NextFunction, Request, Response } from 'express';
import { log } from '../config/logger';
import { endpoints } from '../contracts';
import { AppError, ExternalServiceError, ValidationError } from '../errors';
import { queryOf } from '../middleware/validation.middleware';
import { respond } from '../utils/respond';
import {
  createPendingMetaConnection,
  exchangeCodeForUserToken,
  getAdAccounts,
  getInstagramAccountFromPage,
  getManagedPages,
  verifyMetaOAuthState,
} from '../services/meta.service';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error');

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

    log.warn('Instagram account discovery failed for a Page', {
      pageId: pages[index].id,
      error: errorMessage(result.reason),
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
    log.warn('Ad account discovery failed or no permission', { error: errorMessage(adAccountError) });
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
    pages: pendingPages.map((page) => ({
      pageId: page.pageId,
      pageName: page.pageName,
      instagramAccount: page.instagramAccount && {
        id: page.instagramAccount.id,
        username: page.instagramAccount.username ?? null,
        name: page.instagramAccount.name ?? null,
      },
    })),
    adAccounts,
  };
}

async function handleAdsMetaCallback(oauthState: { userId: string; workspaceId: string }, userToken: { accessToken: string }) {
  let adAccounts: Array<{ id: string; name: string; accountId: string }> = [];
  try {
    adAccounts = await getAdAccounts(userToken.accessToken);
  } catch (adAccountError) {
    log.warn('Ad account discovery failed or no permission', { error: errorMessage(adAccountError) });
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

/** The caller only needs to know whether to try again, not which step failed. */
function toCallbackError(error: unknown): unknown {
  const status = (error as { status?: unknown } | null)?.status;
  if (error instanceof AppError || typeof status !== 'number') {
    return error;
  }
  return status < 500
    ? new ValidationError('Meta connection could not be completed.')
    : new ExternalServiceError('Meta connection could not be completed.');
}

export async function metaCallbackController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { code, state, error } = queryOf(req, endpoints.metaCallback);
    if (error) {
      throw new ValidationError('Meta authorization was not completed.');
    }
    if (!code || !state) {
      throw new ValidationError('Meta callback requires code and state.');
    }

    const oauthState = await verifyMetaOAuthState(state);
    const userToken = await exchangeCodeForUserToken(code);
    const discovery =
      oauthState.purpose === 'ads'
        ? await handleAdsMetaCallback(oauthState, userToken)
        : await handleSocialMetaCallback(oauthState, userToken);
    respond(res, endpoints.metaCallback, { data: discovery });
  } catch (error) {
    next(toCallbackError(error));
  }
}
