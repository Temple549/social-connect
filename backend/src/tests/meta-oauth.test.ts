import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Types } from 'mongoose';
import { selectMetaAccountController } from '../controllers/meta-account.controller';
import { metaCallbackController } from '../controllers/meta-callback.controller';
import { connectMetaAdsController, connectMetaController } from '../controllers/meta-connect.controller';
import { disconnectMetaAccountController } from '../controllers/meta-disconnect.controller';
import { getMetaConnectionStatusController } from '../controllers/meta-status.controller';
import { MetaOAuthConnection } from '../models/MetaOAuthConnection';
import { MetaOAuthState } from '../models/MetaOAuthState';
import { SocialAccount } from '../models/SocialAccount';
import * as metaService from '../services/meta.service';

const userId = new Types.ObjectId().toHexString();
const workspaceId = new Types.ObjectId().toHexString();
const originalCreateState = metaService.createMetaOAuthState;
const originalBuildAuthorizationUrl = metaService.buildMetaAuthorizationUrl;
const originalStateCreate = MetaOAuthState.create;
const originalVerifyState = metaService.verifyMetaOAuthState;
const originalExchangeCode = metaService.exchangeCodeForUserToken;
const originalGetManagedPages = metaService.getManagedPages;
const originalGetInstagramAccount = metaService.getInstagramAccountFromPage;
const originalCreatePendingConnection = metaService.createPendingMetaConnection;
const originalSelectMetaAccount = metaService.selectMetaAccount;
const originalCreateSocialAccount = metaService.createSocialAccount;
const originalConnectionFindOne = MetaOAuthConnection.findOne;
const originalSocialAccountFindOneAndUpdate = SocialAccount.findOneAndUpdate;
const originalSocialAccountDeleteOne = SocialAccount.deleteOne;
const originalSocialAccountFind = SocialAccount.find;

afterEach(() => {
  (metaService as any).createMetaOAuthState = originalCreateState;
  (metaService as any).buildMetaAuthorizationUrl = originalBuildAuthorizationUrl;
  MetaOAuthState.create = originalStateCreate;
  (metaService as any).verifyMetaOAuthState = originalVerifyState;
  (metaService as any).exchangeCodeForUserToken = originalExchangeCode;
  (metaService as any).getManagedPages = originalGetManagedPages;
  (metaService as any).getInstagramAccountFromPage = originalGetInstagramAccount;
  (metaService as any).createPendingMetaConnection = originalCreatePendingConnection;
  (metaService as any).selectMetaAccount = originalSelectMetaAccount;
  (metaService as any).createSocialAccount = originalCreateSocialAccount;
  MetaOAuthConnection.findOne = originalConnectionFindOne;
  SocialAccount.findOneAndUpdate = originalSocialAccountFindOneAndUpdate;
  SocialAccount.deleteOne = originalSocialAccountDeleteOne;
  SocialAccount.find = originalSocialAccountFind;
});

test('builds a code-based Meta authorization URL with exact redirect and scopes', () => {
  const state = 'signed-state';
  const url = new URL(metaService.buildMetaAuthorizationUrl(state, [
    'pages_show_list',
    'instagram_basic',
  ]));

  assert.equal(url.origin, 'https://www.facebook.com');
  assert.match(url.pathname, /^\/v\d+\.\d+\/dialog\/oauth$/);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('redirect_uri'), process.env.META_OAUTH_REDIRECT_URI);
  assert.equal(url.searchParams.get('scope'), 'pages_show_list,instagram_basic');
  assert.ok(url.searchParams.get('client_id'));
});

test('builds a dedicated Meta ads authorization URL with ads_read scope', () => {
  const state = 'ads-state';
  const url = new URL(metaService.buildMetaAuthorizationUrl(state, ['ads_read']));

  assert.equal(url.searchParams.get('scope'), 'ads_read');
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('response_type'), 'code');
});

test('initiates a dedicated Meta ads OAuth flow from authenticated workspace context', async () => {
  let receivedUserId: string | undefined;
  let receivedWorkspaceId: string | undefined;
  let responseStatus: number | undefined;
  let responseBody: any;

  (metaService as any).createMetaOAuthState = async (requestedUserId: string, requestedWorkspaceId: string) => {
    receivedUserId = requestedUserId;
    receivedWorkspaceId = requestedWorkspaceId;
    return 'ads-signed-state';
  };
  (metaService as any).buildMetaAuthorizationUrl = (state: string, permissions: string[]) => {
    return `https://example.test/oauth?state=${state}&scope=${permissions.join(',')}`;
  };

  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return {
        json: (body: unknown) => {
          responseBody = body;
        }
      };
    },
  };

  await connectMetaAdsController(
    { userId, workspaceId } as any,
    response as any,
    () => undefined
  );

  assert.equal(receivedUserId, userId);
  assert.equal(receivedWorkspaceId, workspaceId);
  assert.equal(responseStatus, 200);
  assert.deepEqual(responseBody, { url: 'https://example.test/oauth?state=ads-signed-state&scope=ads_read' });
});

test('persists OAuth state with authenticated user and workspace ownership', async () => {
  let persistedState: Record<string, unknown> | undefined;
  (MetaOAuthState as any).create = async (value: Record<string, unknown>) => {
    persistedState = value;
    return value;
  };

  const state = await metaService.createMetaOAuthState(userId, workspaceId);

  assert.equal(typeof state, 'string');
  assert.equal(state.split('.').length, 2);
  assert.equal((persistedState?.user as Types.ObjectId).toHexString(), userId);
  assert.equal((persistedState?.workspace as Types.ObjectId).toHexString(), workspaceId);
  assert.equal(typeof persistedState?.stateHash, 'string');
  assert.ok(persistedState?.expiresAt instanceof Date);
});

test('initiates OAuth only from authenticated workspace context', async () => {
  let receivedUserId: string | undefined;
  let receivedWorkspaceId: string | undefined;
  let responseStatus: number | undefined;
  let responseBody: any;

  (metaService as any).createMetaOAuthState = async (requestedUserId: string, requestedWorkspaceId: string) => {
    receivedUserId = requestedUserId;
    receivedWorkspaceId = requestedWorkspaceId;
    return 'signed-state';
  };
  (metaService as any).buildMetaAuthorizationUrl = (state: string) => `https://example.test/oauth?state=${state}`;

  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return {
        json: (body: unknown) => {
          responseBody = body;
        }
      };
    },
  };

  await connectMetaController(
    { userId, workspaceId } as any,
    response as any,
    () => undefined
  );

  assert.equal(receivedUserId, userId);
  assert.equal(receivedWorkspaceId, workspaceId);
  assert.equal(responseStatus, 200);
  assert.deepEqual(responseBody, { url: 'https://example.test/oauth?state=signed-state' });
});

test('rejects OAuth initiation without workspace context', async () => {
  let responseStatus: number | undefined;

  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: () => undefined };
    },
  };

  await connectMetaController(
    { userId } as any,
    response as any,
    () => undefined
  );

  assert.equal(responseStatus, 401);
});

test('rejects denied or malformed OAuth callbacks without provider calls', async () => {
  let nextCalled = false;
  let responseStatus: number | undefined;
  let responseBody: unknown;
  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: (body: unknown) => { responseBody = body; } };
    },
  };

  await metaCallbackController(
    { query: { error: 'access_denied', error_description: 'User declined' } } as any,
    response as any,
    () => { nextCalled = true; }
  );
  assert.equal(responseStatus, 400);
  assert.deepEqual(responseBody, { message: 'Meta authorization was not completed.' });
  assert.equal(nextCalled, false);

  responseStatus = undefined;
  responseBody = undefined;
  await metaCallbackController(
    { query: { code: 'missing-state' } } as any,
    response as any,
    () => { nextCalled = true; }
  );
  assert.equal(responseStatus, 400);
  assert.deepEqual(responseBody, { message: 'Meta callback requires code and state.' });
});

test('handles state failure without exposing provider details', async () => {
  let responseStatus: number | undefined;
  let responseBody: unknown;
  (metaService as any).verifyMetaOAuthState = async () => {
    throw Object.assign(new Error('provider state detail'), { status: 400 });
  };

  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: (body: unknown) => { responseBody = body; } };
    },
  };

  await metaCallbackController(
    { query: { code: 'authorization-code', state: 'invalid-state' } } as any,
    response as any,
    () => undefined
  );

  assert.equal(responseStatus, 400);
  assert.deepEqual(responseBody, { message: 'Meta connection could not be completed.' });
  assert.equal(JSON.stringify(responseBody).includes('provider state detail'), false);
});

test('discovers accounts and does not return Page access tokens', async () => {
  let pendingConnectionInput: unknown;
  let responseStatus: number | undefined;
  let responseBody: any;

  (metaService as any).verifyMetaOAuthState = async () => ({ userId, workspaceId });
  (metaService as any).exchangeCodeForUserToken = async () => ({ accessToken: 'server-only-user-token' });
  (metaService as any).getManagedPages = async () => [{
    id: 'page-1',
    name: 'Example Page',
    accessToken: 'server-only-page-token',
    tasks: ['MANAGE'],
    instagramBusinessAccount: { id: 'ig-1' },
  }];
  (metaService as any).getInstagramAccountFromPage = async () => ({
    id: 'ig-1',
    username: 'example',
  });
  (metaService as any).createPendingMetaConnection = async (
    requestedUserId: string,
    requestedWorkspaceId: string,
    userToken: string,
    pages: unknown
  ) => {
    pendingConnectionInput = { requestedUserId, requestedWorkspaceId, userToken, pages };
    return 'connection-1';
  };

  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: (body: unknown) => { responseBody = body; } };
    },
  };

  await metaCallbackController(
    { query: { code: 'authorization-code', state: 'signed-state' } } as any,
    response as any,
    () => undefined
  );

  assert.equal(responseStatus, 200);
  assert.equal(responseBody.connectionId, 'connection-1');
  assert.equal(responseBody.pages[0].pageId, 'page-1');
  assert.equal('pageAccessToken' in responseBody.pages[0], false);
  assert.deepEqual(pendingConnectionInput, {
    requestedUserId: userId,
    requestedWorkspaceId: workspaceId,
    userToken: 'server-only-user-token',
    pages: [{
      pageId: 'page-1',
      pageName: 'Example Page',
      tasks: ['MANAGE'],
      instagramAccount: { id: 'ig-1', username: 'example' },
    }],
  });
});

test('rejects pending account selection from another workspace', async () => {
  let connectionQuery: Record<string, unknown> | undefined;
  (MetaOAuthConnection as any).findOne = (query: Record<string, unknown>) => {
    connectionQuery = query;
    return { select: async () => null };
  };

  await assert.rejects(
    metaService.selectMetaAccount(
      new Types.ObjectId().toHexString(),
      userId,
      new Types.ObjectId().toHexString(),
      'page-1',
      'facebook'
    ),
    (error: { status?: number }) => error.status === 404
  );

  assert.equal(connectionQuery?.user, userId);
  assert.equal(typeof connectionQuery?.workspace, 'string');
  assert.ok(connectionQuery?.expiresAt);
});

test('selection controller uses authenticated workspace context', async () => {
  let selectionContext: string[] = [];
  let accountContext: string | undefined;
  (metaService as any).selectMetaAccount = async (
    connectionId: string,
    requestedUserId: string,
    requestedWorkspaceId: string,
    pageId: string,
    platform: string
  ) => {
    selectionContext = [connectionId, requestedUserId, requestedWorkspaceId, pageId, platform];
    return {
      platform: 'facebook',
      platformAccountId: 'page-1',
      accountName: 'Example Page',
      pageId: 'page-1',
      pageAccessToken: 'server-only-page-token',
      instagramAccount: null,
    };
  };
  (metaService as any).createSocialAccount = async (requestedWorkspaceId: string) => {
    accountContext = requestedWorkspaceId;
    return { id: 'social-account-1' };
  };

  let responseStatus: number | undefined;
  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: () => undefined };
    },
  };

  await selectMetaAccountController(
    {
      userId,
      workspaceId,
      body: {
        connectionId: new Types.ObjectId().toHexString(),
        pageId: 'page-1',
        platform: 'facebook',
        workspaceId: new Types.ObjectId().toHexString(),
      },
    } as any,
    response as any,
    () => undefined
  );

  assert.equal(selectionContext[1], userId);
  assert.equal(selectionContext[2], workspaceId);
  assert.equal(accountContext, workspaceId);
  assert.equal(responseStatus, 201);
});

test('persists encrypted SocialAccount credentials without returning the token', async () => {
  let persistedQuery: Record<string, unknown> | undefined;
  let persistedUpdate: Record<string, unknown> | undefined;
  const accountId = new Types.ObjectId();
  const createdAt = new Date();
  const updatedAt = new Date();
  const tokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
  (SocialAccount as any).findOneAndUpdate = async (
    query: Record<string, unknown>,
    update: Record<string, unknown>
  ) => {
    persistedQuery = query;
    persistedUpdate = update;
    return {
      ...(query as object),
      ...((update.$set ?? {}) as object),
      _id: accountId,
      createdAt,
      updatedAt,
    };
  };

  const result = await metaService.createSocialAccount(workspaceId, {
    platform: 'facebook',
    platformAccountId: 'page-1',
    accountName: 'Example Page',
    pageId: 'page-1',
    pageAccessToken: 'server-only-page-token',
    tokenExpiresAt,
    instagramAccount: null,
  });

  assert.equal((persistedQuery?.workspace as Types.ObjectId).toHexString(), workspaceId);
  assert.equal(persistedQuery?.platform, 'facebook');
  assert.equal(persistedQuery?.platformAccountId, 'page-1');
  assert.notEqual((persistedUpdate?.$set as Record<string, unknown>).encryptedAccessToken, 'server-only-page-token');
  assert.equal((persistedUpdate?.$set as Record<string, unknown>).tokenExpiresAt, tokenExpiresAt);
  assert.equal('encryptedAccessToken' in result, false);
  assert.equal(result.id, accountId.toHexString());
  assert.equal(result.workspace.toHexString(), workspaceId);
});

test('rejects duplicate SocialAccount connections with a conflict', async () => {
  (SocialAccount as any).findOneAndUpdate = async () => {
    throw Object.assign(new Error('duplicate'), { code: 11000 });
  };

  await assert.rejects(
    metaService.createSocialAccount(workspaceId, {
      platform: 'facebook',
      platformAccountId: 'page-1',
      accountName: 'Example Page',
      pageId: 'page-1',
      pageAccessToken: 'server-only-page-token',
      instagramAccount: null,
    }),
    (error: { status?: number }) => error.status === 409
  );
});

test('rejects SocialAccount persistence without a valid workspace', async () => {
  await assert.rejects(
    metaService.createSocialAccount('not-an-object-id', {
      platform: 'facebook',
      platformAccountId: 'page-1',
      accountName: 'Example Page',
      pageId: 'page-1',
      pageAccessToken: 'server-only-page-token',
      instagramAccount: null,
    }),
    (error: { status?: number }) => error.status === 400
  );
});

test('disconnects only the SocialAccount in the authenticated workspace', async () => {
  let deleteQuery: Record<string, unknown> | undefined;
  const accountId = new Types.ObjectId().toHexString();
  (SocialAccount as any).deleteOne = async (query: Record<string, unknown>) => {
    deleteQuery = query;
    return { deletedCount: 1 };
  };

  await metaService.disconnectSocialAccount(accountId, workspaceId);

  assert.deepEqual(deleteQuery, {
    _id: accountId,
    workspace: workspaceId,
  });
});

test('does not disconnect a SocialAccount from another workspace', async () => {
  let deleteQuery: Record<string, unknown> | undefined;
  (SocialAccount as any).deleteOne = async (query: Record<string, unknown>) => {
    deleteQuery = query;
    return { deletedCount: 0 };
  };

  await assert.rejects(
    metaService.disconnectSocialAccount(new Types.ObjectId().toHexString(), workspaceId),
    (error: { status?: number }) => error.status === 404
  );
  assert.equal(deleteQuery?.workspace, workspaceId);
});

test('rejects disconnect requests with an invalid account ID', async () => {
  let responseStatus: number | undefined;
  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: () => undefined };
    },
  };

  await disconnectMetaAccountController(
    { params: { accountId: 'invalid' }, workspaceId } as any,
    response as any,
    () => undefined
  );

  assert.equal(responseStatus, 400);
});

test('lists workspace-scoped connection status without encrypted credentials', async () => {
  let statusQuery: Record<string, unknown> | undefined;
  const expiredAt = new Date(Date.now() - 1000);
  const accountId = new Types.ObjectId();
  (SocialAccount as any).find = (query: Record<string, unknown>) => {
    statusQuery = query;
    return {
      sort: () => ({
        lean: async () => [{
          _id: accountId,
          workspace: new Types.ObjectId(workspaceId),
          platform: 'facebook',
          platformAccountId: 'page-1',
          accountName: 'Example Page',
          pageId: 'page-1',
          encryptedAccessToken: 'must-not-leak',
          tokenExpiresAt: expiredAt,
          status: 'connected',
          createdAt: new Date(),
          updatedAt: new Date(),
        }],
      }),
    };
  };

  const result = await metaService.getMetaConnectionStatuses(workspaceId);

  assert.deepEqual(statusQuery, { workspace: workspaceId });
  assert.equal(result[0]?.status, 'expired');
  assert.equal('encryptedAccessToken' in (result[0] ?? {}), false);
  assert.equal(result[0]?.id, accountId.toHexString());
});

test('requires workspace context for connection status', async () => {
  let responseStatus: number | undefined;
  const response = {
    status(statusCode: number) {
      responseStatus = statusCode;
      return { json: () => undefined };
    },
  };

  await getMetaConnectionStatusController(
    {} as any,
    response as any,
    () => undefined
  );

  assert.equal(responseStatus, 401);
});
