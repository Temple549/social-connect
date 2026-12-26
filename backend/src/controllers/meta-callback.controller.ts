import { NextFunction, Request, Response } from 'express';
import env from '../config/env';
import { log } from '../config/logger';
import { endpoints } from '../contracts';
import { AppError, ExternalServiceError, RateLimitError, ValidationError } from '../errors';
import { queryOf } from '../middleware/validation.middleware';
import { canCreateContent, META_ADS_OAUTH_PERMISSIONS, META_OAUTH_PERMISSIONS } from '../services/meta-permissions';
import {
  createPendingMetaConnection,
  exchangeCodeForUserToken,
  exchangeForLongLivedToken,
  getAdAccounts,
  getInstagramAccountFromPage,
  getManagedPages,
  inspectToken,
  isMobileOAuthState,
  PendingMetaPage,
  verifyMetaOAuthState,
} from '../services/meta.service';
import { respond } from '../utils/respond';

/**
 * Where Facebook returns the browser. It only passes the result on to the frontend,
 * where the signed-in user finishes. The URL fragment is never sent to a server,
 * so the code stays out of frontend logs and referrers.
 */
export function metaRedirectController(req: Request, res: Response, next: NextFunction): void {
  if (!env.FRONTEND_URL) {
    next(new Error('FRONTEND_URL is not configured.'));
    return;
  }

  const { code, state, error } = queryOf(req, endpoints.metaCallback);
  const result = new URLSearchParams();
  if (!error && code && state) {
    result.set('code', code);
    result.set('state', state);
  } else {
    result.set('error', error === 'access_denied' ? 'denied' : 'failed');
  }

  // The app reads a query; the web page reads a fragment, which no server ever sees.
  const target = isMobileOAuthState(state)
    ? `socialconnect://auth/callback?${result}`
    : new URL(`/auth/callback#${result}`, env.FRONTEND_URL).toString();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.redirect(endpoints.metaCallback.status, target);
}

async function discoverPages(userAccessToken: string): Promise<PendingMetaPage[]> {
  const pages = await getManagedPages(userAccessToken);
  const instagramAccounts = await Promise.allSettled(pages.map(getInstagramAccountFromPage));

  return pages.map((page, index) => {
    const instagram = instagramAccounts[index];
    if (instagram.status === 'rejected') {
      // The Page itself can still be connected.
      log.warn('Instagram account discovery failed for a Page', { pageId: page.id });
    }
    return {
      pageId: page.id,
      pageName: page.name,
      tasks: page.tasks,
      instagramAccount: instagram.status === 'fulfilled' ? instagram.value : null,
    };
  });
}

/** The caller only needs to know whether to try again, not which step failed. */
function toConnectionError(error: unknown): unknown {
  const status = (error as { status?: unknown } | null)?.status;
  if (error instanceof AppError || typeof status !== 'number') {
    return error;
  }
  if (status === 429) {
    return new RateLimitError((error as Error).message);
  }
  return status < 500
    ? new ValidationError('Meta connection could not be completed. Please start again.')
    : new ExternalServiceError('Meta could not be reached. Please try again in a few minutes.');
}

/** Finish a connection for the signed-in user who started it. */
export async function completeMetaConnectionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { code, state } = req.body as { code: string; state: string };
    const signedIn = { userId: req.userId!, workspaceId: req.workspaceId! };
    const { purpose } = await verifyMetaOAuthState(state, signedIn);

    const { accessToken: shortLivedToken } = await exchangeCodeForUserToken(code);
    const userToken = await exchangeForLongLivedToken(shortLivedToken);
    const details = await inspectToken(userToken);
    if (!details.isValid) {
      throw new ValidationError('Meta connection could not be completed. Please start again.');
    }

    const granted = details.grants.map(({ permission }) => permission);
    const isAds = purpose === 'ads';
    const requested = isAds ? META_ADS_OAUTH_PERMISSIONS : META_OAUTH_PERMISSIONS;
    const pages = isAds ? [] : await discoverPages(userToken);
    const adAccounts = isAds && granted.includes('ads_read') ? await getAdAccounts(userToken) : [];

    const connectionId = await createPendingMetaConnection(
      signedIn.userId,
      signedIn.workspaceId,
      userToken,
      pages,
      details.expiresAt
    );

    respond(res, endpoints.completeMetaConnection, {
      data: {
        message: 'Meta accounts discovered. Select an account to continue.',
        connectionId,
        missingPermissions: requested.filter((permission) => !granted.includes(permission)),
        pages: pages.map((page) => ({
          pageId: page.pageId,
          pageName: page.pageName,
          canPublish: canCreateContent(page.tasks),
          instagramAccount: page.instagramAccount && {
            id: page.instagramAccount.id,
            username: page.instagramAccount.username ?? null,
            name: page.instagramAccount.name ?? null,
          },
        })),
        adAccounts,
      },
    });
  } catch (error) {
    next(toConnectionError(error));
  }
}
