import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { Types } from 'mongoose';
import env from '../config/env';
import { log } from '../config/logger';
import { AdAccount } from '../models/AdAccount';
import { MetaOAuthConnection } from '../models/MetaOAuthConnection';
import { MetaOAuthState as MetaOAuthStateModel } from '../models/MetaOAuthState';
import { ISocialAccount, SocialAccount } from '../models/SocialAccount';
import { signRequest } from './meta-signature';
import { describeAccess, MetaGrant, permissionsFor } from './meta-permissions';
import type { Capabilities } from '../contracts';

const META_AUTH_HOST = 'https://www.facebook.com';
const META_GRAPH_HOST = 'https://graph.facebook.com';
const META_STATE_TTL_SECONDS = 10 * 60;
const META_REQUEST_TIMEOUT_MS = 15_000;
const META_PAGE_SIZE = 100;
const META_MAX_PAGES = 20;
/** Meta's "too many calls" codes for apps, users, Pages and Instagram accounts. */
const META_RATE_LIMIT_CODES = [4, 17, 341, 80001, 80002];

export type MetaOAuthPurpose = 'social' | 'ads';

export interface MetaOAuthState {
  userId: string;
  workspaceId: string;
  nonce: string;
  expiresAt: number;
  purpose: MetaOAuthPurpose;
  /** Set when the mobile app started the connection, so the result returns there. */
  client?: 'mobile';
}

export interface MetaUserToken {
  accessToken: string;
  tokenType?: string;
  expiresIn?: number;
}

/** What Meta reports about a token. */
export interface MetaTokenDetails {
  isValid: boolean;
  grants: MetaGrant[];
  /** Undefined when the token has no end date. */
  expiresAt?: Date;
  dataAccessExpiresAt?: Date;
}

export interface MetaManagedPage {
  id: string;
  name: string;
  accessToken: string;
  tasks?: string[];
  instagramBusinessAccount?: {
    id: string;
  };
}

export interface MetaInstagramAccount {
  id: string;
  username?: string;
  name?: string;
}

export interface PendingMetaPage {
  pageId: string;
  pageName: string;
  tasks?: string[];
  instagramAccount: MetaInstagramAccount | null;
}

export interface SelectedMetaAccount {
  platform: 'facebook' | 'instagram';
  platformAccountId: string;
  accountName: string;
  pageId: string;
  pageAccessToken: string;
  tokenExpiresAt?: Date;
  dataAccessExpiresAt?: Date;
  grantedPermissions?: string[];
  pageTasks?: string[];
  instagramAccount: MetaInstagramAccount | null;
}

export interface MetaConnectionStatus {
  id: string;
  platform: 'facebook' | 'instagram';
  platformAccountId: string;
  accountName: string;
  pageId: string;
  tokenExpiresAt?: Date;
  dataAccessExpiresAt?: Date;
  lastCheckedAt?: Date;
  capabilities: Capabilities | null;
  missingPermissions: string[];
  status: ISocialAccount['status'];
  createdAt: Date;
  updatedAt: Date;
}

/** Describe a saved account without its credentials. */
function toConnectionStatus(account: ISocialAccount & { _id: Types.ObjectId }): MetaConnectionStatus {
  const hasExpired = Boolean(account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now());
  const access = account.grantedPermissions
    ? describeAccess(account.platform, account.grantedPermissions, account.pageTasks)
    : { capabilities: null, missingPermissions: [] };
  return {
    id: account._id.toString(),
    platform: account.platform,
    platformAccountId: account.platformAccountId,
    accountName: account.accountName,
    pageId: account.pageId,
    tokenExpiresAt: account.tokenExpiresAt,
    dataAccessExpiresAt: account.dataAccessExpiresAt,
    lastCheckedAt: account.lastCheckedAt,
    ...access,
    status: account.status === 'connected' && hasExpired ? 'expired' : account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

function createServiceError(message: string, status = 502): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function getStateSigningKey(): Buffer {
  return Buffer.from(env.JWT_ACCESS_SECRET, 'utf8');
}

function signStatePayload(payload: string): string {
  return createHmac('sha256', getStateSigningKey()).update(payload).digest('base64url');
}

function hashState(state: string): string {
  return createHash('sha256').update(state).digest('hex');
}

export async function createMetaOAuthState(
  userId: string,
  workspaceId: string,
  purpose: MetaOAuthPurpose = 'social',
  client?: 'mobile'
): Promise<string> {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid OAuth state ownership context.', 400);
  }

  const state: MetaOAuthState = {
    userId,
    workspaceId,
    nonce: randomBytes(32).toString('base64url'),
    expiresAt: Math.floor(Date.now() / 1000) + META_STATE_TTL_SECONDS,
    purpose,
    ...(client ? { client } : {}),
  };
  const payload = Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
  const signedState = `${payload}.${signStatePayload(payload)}`;

  await MetaOAuthStateModel.create({
    user: new Types.ObjectId(userId),
    workspace: new Types.ObjectId(workspaceId),
    purpose,
    stateHash: hashState(signedState),
    expiresAt: new Date(state.expiresAt * 1000),
  });

  return signedState;
}

/** Whether a state came from the mobile app. Only says where to send the browser. */
export function isMobileOAuthState(state: string | undefined): boolean {
  try {
    const payload = Buffer.from(state?.split('.')[0] ?? '', 'base64url').toString('utf8');
    return (JSON.parse(payload) as Partial<MetaOAuthState>).client === 'mobile';
  } catch {
    return false;
  }
}

/**
 * Check a state and use it up. It must belong to the signed-in user: otherwise
 * someone could send a victim their own link and receive the victim's Pages.
 * A state that belongs to someone else is refused without being used.
 */
export async function verifyMetaOAuthState(
  state: string,
  signedIn: { userId: string; workspaceId: string }
): Promise<MetaOAuthState> {
  const parts = state.split('.');
  if (parts.length !== 2) {
    throw createServiceError('Invalid Meta OAuth state.', 400);
  }
  const [payload, signature] = parts;

  const expectedSignature = signStatePayload(payload);
  const signatureBuffer = Buffer.from(signature, 'base64url');
  const expectedBuffer = Buffer.from(expectedSignature, 'base64url');

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    throw createServiceError('Invalid Meta OAuth state.', 400);
  }

  try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MetaOAuthState;
    const purpose = parsed.purpose ?? 'social';
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.workspaceId !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      !['social', 'ads'].includes(purpose) ||
      parsed.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      throw new Error('Invalid or expired state.');
    }
    if (parsed.userId !== signedIn.userId || parsed.workspaceId !== signedIn.workspaceId) {
      throw new Error('OAuth state belongs to another user.');
    }
    const consumedState = await MetaOAuthStateModel.findOneAndUpdate(
      {
        stateHash: hashState(state),
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { new: true }
    ).lean();

    if (!consumedState) {
      throw new Error('OAuth state was already used or has expired.');
    }

    if (
      consumedState.user.toString() !== parsed.userId ||
      consumedState.workspace.toString() !== parsed.workspaceId
    ) {
      throw new Error('OAuth state ownership mismatch.');
    }

    return { ...parsed, purpose };
  } catch {
    throw createServiceError(
      'This connection attempt is no longer valid. Please start again.',
      400
    );
  }
}

export function buildMetaAuthorizationUrl(
  state: string,
  permissions: string[],
  options: { rerequest?: boolean; configId?: string } = {}
): string {
  const url = new URL(`${META_AUTH_HOST}/${env.META_API_VERSION}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: env.META_APP_ID,
    redirect_uri: env.META_OAUTH_REDIRECT_URI,
    state,
    response_type: 'code',
    ...(options.configId ? { config_id: options.configId } : { scope: permissions.join(',') }),
    // Without this, Facebook never asks again for a permission the person declined.
    ...(options.rerequest ? { auth_type: 'rerequest' } : {}),
  }).toString();
  return url.toString();
}

async function getMetaJson<T>(url: URL, accessToken?: string): Promise<T> {
  let status: number;
  let ok: boolean;
  let body: string;
  try {
    const response = await fetch(url, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      signal: AbortSignal.timeout(META_REQUEST_TIMEOUT_MS),
    });
    ({ status, ok } = response);
    body = await response.text();
  } catch (error) {
    log.warn('Meta could not be reached', {
      reason: error instanceof Error ? error.name : 'Unknown error',
    });
    throw createServiceError('Meta could not be reached. Please try again.');
  }
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw createServiceError('Meta returned an invalid response.');
  }

  if (!ok) {
    // Meta's own text can hold account details, so it is neither logged nor returned.
    const provider = (parsed as { error?: { code?: unknown; type?: unknown } } | null)?.error;
    log.warn('Meta request failed', {
      httpStatus: status,
      providerCode: provider?.code,
      providerType: provider?.type,
    });
    if (META_RATE_LIMIT_CODES.includes(Number(provider?.code))) {
      throw createServiceError('Meta is limiting requests. Please try again later.', 429);
    }
    throw createServiceError(
      'Meta did not accept the request.',
      status >= 400 && status < 500 ? 400 : 502
    );
  }

  return parsed as T;
}

export async function exchangeCodeForUserToken(code: string): Promise<MetaUserToken> {
  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/oauth/access_token`);
  url.search = new URLSearchParams({
    client_id: env.META_APP_ID,
    client_secret: env.META_APP_SECRET,
    redirect_uri: env.META_OAUTH_REDIRECT_URI,
    code,
  }).toString();

  const token = await getMetaJson<{
    access_token?: string;
    token_type?: string;
    expires_in?: number;
  }>(url);

  if (!token.access_token) {
    throw createServiceError('Meta did not return a user access token.');
  }

  return {
    accessToken: token.access_token,
    tokenType: token.token_type,
    expiresIn: token.expires_in,
  };
}

/** Read a whole list. The cursor is used, not the "next" link, so the host cannot change. */
async function getAllMetaItems<T>(path: string, fields: string, accessToken: string): Promise<T[]> {
  const items: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < META_MAX_PAGES; page += 1) {
    const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/${path}`);
    url.search = new URLSearchParams({
      fields,
      limit: String(META_PAGE_SIZE),
      ...(after ? { after } : {}),
    }).toString();
    signRequest(url, accessToken);

    const response = await getMetaJson<{
      data?: T[];
      paging?: { cursors?: { after?: string }; next?: string };
    }>(url, accessToken);
    items.push(...(response.data ?? []));
    after = response.paging?.cursors?.after;
    if (!response.paging?.next || !after) return items;
  }
  log.warn('Stopped reading a long Meta list', { path, items: items.length });
  return items;
}

/**
 * Swap a token that lasts hours for one that lasts about 60 days. Page tokens
 * made from the long-lived token have no end date; others stop within hours.
 */
export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<string> {
  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/oauth/access_token`);
  url.search = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: env.META_APP_ID,
    client_secret: env.META_APP_SECRET,
    fb_exchange_token: shortLivedToken,
  }).toString();

  const token = await getMetaJson<{ access_token?: string }>(url);
  if (!token.access_token) {
    throw createServiceError('Meta did not return a long-lived access token.');
  }
  return token.access_token;
}

/** Ask Meta what a token is for, what it allows and when it ends. */
export async function inspectToken(token: string): Promise<MetaTokenDetails> {
  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/debug_token`);
  url.searchParams.set('input_token', token);
  const { data } = await getMetaJson<{
    data?: {
      app_id?: string | number;
      is_valid?: boolean;
      expires_at?: number;
      data_access_expires_at?: number;
      scopes?: string[];
      granular_scopes?: Array<{ scope?: string; target_ids?: Array<string | number> }>;
    };
  }>(url, `${env.META_APP_ID}|${env.META_APP_SECRET}`);

  if (typeof data?.is_valid !== 'boolean') {
    throw createServiceError('Meta returned an invalid response.');
  }

  // Meta uses 0 for "no end date".
  const toDate = (seconds?: number) => (seconds ? new Date(seconds * 1000) : undefined);
  const targets = new Map(
    (data.granular_scopes ?? []).map(({ scope, target_ids }) => [scope, target_ids?.map(String)])
  );
  return {
    isValid: data.is_valid && String(data.app_id) === env.META_APP_ID,
    grants: (data.scopes ?? []).map((permission) => ({
      permission,
      targetIds: targets.get(permission),
    })),
    expiresAt: toDate(data.expires_at),
    dataAccessExpiresAt: toDate(data.data_access_expires_at),
  };
}

export async function getManagedPages(userAccessToken: string): Promise<MetaManagedPage[]> {
  const pages = await getAllMetaItems<{
    id: string;
    name: string;
    access_token: string;
    tasks?: string[];
    instagram_business_account?: { id: string };
  }>('me/accounts', 'id,name,access_token,tasks,instagram_business_account', userAccessToken);

  return pages.map((page) => ({
    id: page.id,
    name: page.name,
    accessToken: page.access_token,
    tasks: page.tasks,
    instagramBusinessAccount: page.instagram_business_account,
  }));
}

export async function getInstagramAccountFromPage(
  page: MetaManagedPage
): Promise<MetaInstagramAccount | null> {
  if (!page.instagramBusinessAccount?.id) {
    return null;
  }

  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/${page.instagramBusinessAccount.id}`);
  url.search = new URLSearchParams({
    fields: 'id,username,name',
  }).toString();
  signRequest(url, page.accessToken);

  return getMetaJson<MetaInstagramAccount>(url, page.accessToken);
}

export async function createPendingMetaConnection(
  userId: string,
  workspaceId: string,
  userAccessToken: string,
  pages: PendingMetaPage[],
  tokenExpiresAt?: Date
): Promise<string> {
  const connection = await MetaOAuthConnection.create({
    user: new Types.ObjectId(userId),
    workspace: new Types.ObjectId(workspaceId),
    encryptedUserAccessToken: encryptToken(userAccessToken),
    tokenExpiresAt,
    pages: pages.map((page) => ({
      pageId: page.pageId,
      pageName: page.pageName,
      tasks: page.tasks,
      instagramAccount: page.instagramAccount ?? undefined,
    })),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });

  return connection._id.toString();
}

function getTokenEncryptionKey(): Buffer {
  const encodedKey = env.META_TOKEN_ENCRYPTION_KEY;
  if (!encodedKey) {
    throw new Error('Invalid META_TOKEN_ENCRYPTION_KEY.');
  }

  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY must decode to 32 bytes.');
  }
  return key;
}

function encryptToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv, authTag, encrypted].map((value) => value.toString('base64')).join('.');
}

export function decryptToken(encryptedToken: string): string {
  const [ivValue, authTagValue, encryptedValue] = encryptedToken.split('.');
  if (!ivValue || !authTagValue || !encryptedValue) {
    throw new Error('Invalid encrypted Meta token.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getTokenEncryptionKey(),
    Buffer.from(ivValue, 'base64')
  );
  decipher.setAuthTag(Buffer.from(authTagValue, 'base64'));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export async function getSocialAccountAccessToken(
  accountId: string,
  workspaceId: string
): Promise<string> {
  if (!Types.ObjectId.isValid(accountId) || !Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid social account or workspace.', 400);
  }

  const account = await SocialAccount.findOne({
    _id: accountId,
    workspace: workspaceId,
    status: 'connected',
    $or: [
      { tokenExpiresAt: { $exists: false } },
      { tokenExpiresAt: { $gt: new Date() } },
    ],
  }).select('+encryptedAccessToken').lean();

  if (!account) {
    throw createServiceError('Social account not found, disconnected, or expired.', 404);
  }

  return decryptToken(account.encryptedAccessToken);
}

export async function getPendingMetaUserAccessToken(
  connectionId: string,
  userId: string,
  workspaceId: string
): Promise<string> {
  const connection = await MetaOAuthConnection.findOne({
    _id: connectionId,
    user: userId,
    workspace: workspaceId,
    expiresAt: { $gt: new Date() },
  }).select('+encryptedUserAccessToken');

  if (!connection) {
    throw createServiceError('Pending Meta connection not found or expired.', 404);
  }

  return decryptToken(connection.encryptedUserAccessToken);
}

export async function selectMetaAccount(
  connectionId: string,
  userId: string,
  workspaceId: string,
  pageId: string,
  platform: 'facebook' | 'instagram'
): Promise<SelectedMetaAccount> {
  if (
    !Types.ObjectId.isValid(connectionId) ||
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(workspaceId) ||
    !pageId.trim() ||
    !['facebook', 'instagram'].includes(platform)
  ) {
    throw createServiceError('Invalid Meta account selection.', 400);
  }

  const connection = await MetaOAuthConnection.findOne({
    _id: connectionId,
    user: userId,
    workspace: workspaceId,
    expiresAt: { $gt: new Date() },
  }).select('+encryptedUserAccessToken');

  if (!connection) {
    throw createServiceError('Pending Meta connection not found or expired.', 404);
  }

  const storedPage = connection.pages.find((page) => page.pageId === pageId);
  if (!storedPage) {
    throw createServiceError('Selected Meta Page was not found in this connection.', 404);
  }

  const userAccessToken = decryptToken(connection.encryptedUserAccessToken);
  const pageUrl = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/${pageId}`);
  pageUrl.search = new URLSearchParams({
    fields: 'name,access_token,instagram_business_account',
  }).toString();
  signRequest(pageUrl, userAccessToken);

  const page = await getMetaJson<{
    id?: string;
    name?: string;
    access_token?: string;
    instagram_business_account?: { id: string };
  }>(pageUrl, userAccessToken);

  if (page.id !== pageId) {
    throw createServiceError('Meta returned a different Page than the one selected.', 502);
  }

  if (!page.access_token) {
    throw createServiceError('Meta did not return a Page access token.');
  }

  const details = await inspectToken(page.access_token);
  if (!details.isValid) {
    throw createServiceError('Meta returned a Page token that does not work. Please start again.', 400);
  }

  const instagramAccount = await getInstagramAccountFromPage({
    id: page.id ?? pageId,
    name: page.name ?? storedPage.pageName,
    accessToken: page.access_token,
    instagramBusinessAccount: page.instagram_business_account,
  });

  if (platform === 'instagram' && !instagramAccount) {
    throw createServiceError('The selected Page has no linked Instagram account.', 404);
  }

  const access = {
    pageAccessToken: page.access_token,
    tokenExpiresAt: details.expiresAt,
    dataAccessExpiresAt: details.dataAccessExpiresAt,
    grantedPermissions: permissionsFor(
      details.grants,
      [pageId, instagramAccount?.id].filter((id): id is string => Boolean(id))
    ),
    pageTasks: storedPage.tasks,
  };

  if (platform === 'instagram') {
    const selectedInstagramAccount = instagramAccount as MetaInstagramAccount;

    if (storedPage.instagramAccount?.id !== selectedInstagramAccount.id) {
      throw createServiceError(
        'The selected Instagram account no longer matches the discovered account.',
        409
      );
    }

    return {
      platform,
      platformAccountId: selectedInstagramAccount.id,
      accountName: selectedInstagramAccount.username ?? selectedInstagramAccount.name ?? storedPage.pageName,
      pageId,
      ...access,
      instagramAccount: selectedInstagramAccount,
    };
  }

  return {
    platform,
    platformAccountId: page.id ?? pageId,
    accountName: page.name ?? storedPage.pageName,
    pageId,
    ...access,
    instagramAccount,
  };
}

export async function createSocialAccount(
  workspaceId: string,
  selectedAccount: SelectedMetaAccount
): Promise<MetaConnectionStatus> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace for social account.', 400);
  }

  const encryptedAccessToken = encryptToken(selectedAccount.pageAccessToken);
  let account;
  try {
    account = await SocialAccount.findOneAndUpdate(
      {
        workspace: new Types.ObjectId(workspaceId),
        platform: selectedAccount.platform,
        platformAccountId: selectedAccount.platformAccountId,
      },
      {
        $set: {
          accountName: selectedAccount.accountName,
          pageId: selectedAccount.pageId,
          encryptedAccessToken,
          grantedPermissions: selectedAccount.grantedPermissions,
          pageTasks: selectedAccount.pageTasks,
          lastCheckedAt: new Date(),
          status: 'connected',
          ...(selectedAccount.tokenExpiresAt && { tokenExpiresAt: selectedAccount.tokenExpiresAt }),
          ...(selectedAccount.dataAccessExpiresAt && {
            dataAccessExpiresAt: selectedAccount.dataAccessExpiresAt,
          }),
        },
        // An old problem or end date must not outlive the token it described.
        $unset: {
          problemSince: 1,
          nextCheckAt: 1,
          ...(!selectedAccount.tokenExpiresAt && { tokenExpiresAt: 1 }),
          ...(!selectedAccount.dataAccessExpiresAt && { dataAccessExpiresAt: 1 }),
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    if (!account) {
      throw new Error('Social account was not persisted.');
    }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw createServiceError(
        'Social account is already connected to this workspace.',
        409
      );
    }

    throw error;
  }

  return toConnectionStatus(account);
}

/**
 * Ask Meta whether a saved connection still works, and record the answer.
 * If Meta cannot be reached, nothing changes: that says nothing about the token.
 */
export async function verifySocialAccount(
  accountId: string,
  workspaceId: string
): Promise<MetaConnectionStatus> {
  const filter = { _id: accountId, workspace: workspaceId };
  const account = await SocialAccount.findOne(filter).select('+encryptedAccessToken').lean();
  if (!account) {
    throw createServiceError('Social account not found in this workspace.', 404);
  }

  let token: string | undefined;
  try {
    token = decryptToken(account.encryptedAccessToken);
  } catch {
    log.error('A saved Meta token could not be decrypted', { accountId });
  }

  // An older problem keeps its date, so that it is not reported as new
  const problemSince = account.problemSince ?? new Date();
  let update: Partial<ISocialAccount> = { status: 'error', problemSince };
  if (token) {
    const details = await inspectToken(token);
    update = details.isValid
      ? {
          status: 'connected',
          grantedPermissions: permissionsFor(details.grants, [account.pageId, account.platformAccountId]),
          tokenExpiresAt: details.expiresAt,
          dataAccessExpiresAt: details.dataAccessExpiresAt,
        }
      : { status: 'expired', problemSince };
  }

  // Matching the token avoids overwriting a reconnection made while Meta was answering.
  const updated = await SocialAccount.findOneAndUpdate(
    { ...filter, encryptedAccessToken: account.encryptedAccessToken },
    {
      $set: { ...update, lastCheckedAt: new Date() },
      ...(update.status === 'connected' ? { $unset: { problemSince: 1 } } : {}),
    },
    { returnDocument: 'after' }
  ).lean();
  const current = updated ?? (await SocialAccount.findOne(filter).lean());
  if (!current) {
    throw createServiceError('Social account not found in this workspace.', 404);
  }
  return toConnectionStatus(current);
}

export async function disconnectSocialAccount(
  accountId: string,
  workspaceId: string
): Promise<void> {
  if (!Types.ObjectId.isValid(accountId) || !Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid social account or workspace.', 400);
  }

  const result = await SocialAccount.deleteOne({
    _id: accountId,
    workspace: workspaceId,
  });

  if (result.deletedCount !== 1) {
    throw createServiceError('Social account not found in this workspace.', 404);
  }
}

export async function getMetaConnectionStatuses(
  workspaceId: string
): Promise<MetaConnectionStatus[]> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace for social accounts.', 400);
  }

  const accounts = await SocialAccount.find({ workspace: workspaceId })
    .sort({ createdAt: -1 })
    .lean();

  return accounts.map(toConnectionStatus);
}

// ========== Ad Account Discovery ==========

export interface MetaAdAccount {
  id: string;
  name: string;
  accountId: string;
  currency?: string;
}

/**
 * Retrieve ad accounts accessible to the user.
 * Requires `ads_read` permission.
 */
export async function getAdAccounts(userAccessToken: string): Promise<MetaAdAccount[]> {
  const accounts = await getAllMetaItems<{
    id: string;
    name?: string;
    account_id?: string;
    currency?: string;
  }>(
    'me/adaccounts',
    'id,name,account_id,currency',
    userAccessToken
  );

  return accounts.map((account) => ({
    id: account.id,
    name: account.name ?? 'Unnamed Ad Account',
    accountId: account.account_id ?? account.id,
    currency: account.currency,
  }));
}

export interface SelectedAdAccount {
  adAccountId: string;
  accountName: string;
  currency?: string;
  userAccessToken: string;
  tokenExpiresAt?: Date;
}

/**
 * Select an ad account from the pending connection.
 * Returns ad account details and user access token.
 */
export async function selectAdAccount(
  connectionId: string,
  userId: string,
  workspaceId: string,
  adAccountId: string
): Promise<SelectedAdAccount> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(workspaceId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    throw createServiceError('Invalid ad account selection context.', 400);
  }

  const connection = await MetaOAuthConnection.findOne({
    _id: connectionId,
    user: userId,
    workspace: workspaceId,
  }).select('+encryptedUserAccessToken');

  if (!connection) {
    throw createServiceError('Pending Meta connection not found or expired.', 404);
  }

  if (connection.expiresAt < new Date()) {
    throw createServiceError('Pending Meta connection has expired.', 410);
  }

  const userAccessToken = decryptToken(connection.encryptedUserAccessToken);

  // Verify the ad account exists and is accessible
  const adAccounts = await getAdAccounts(userAccessToken);
  const selectedAdAccount = adAccounts.find(
    (account) => account.id === adAccountId || account.accountId === adAccountId
  );

  if (!selectedAdAccount) {
    throw createServiceError('Selected ad account not found or not accessible.', 404);
  }

  return {
    adAccountId: selectedAdAccount.id,
    accountName: selectedAdAccount.name,
    currency: selectedAdAccount.currency,
    userAccessToken,
    tokenExpiresAt: connection.tokenExpiresAt,
  };
}

export interface CreatedAdAccount {
  id: string;
  workspace: Types.ObjectId;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
  currency?: string;
  tokenExpiresAt?: Date;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Create or update AdAccount in the workspace.
 * Upserts based on workspace + adAccountId.
 */
export async function createAdAccount(
  workspaceId: string,
  selectedAdAccount: SelectedAdAccount
): Promise<CreatedAdAccount> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace for ad account.', 400);
  }

  const encryptedAccessToken = encryptToken(selectedAdAccount.userAccessToken);

  let account;
  try {
    account = await AdAccount.findOneAndUpdate(
      {
        workspace: new Types.ObjectId(workspaceId),
        platform: 'meta',
        adAccountId: selectedAdAccount.adAccountId,
      },
      {
        $set: {
          accountName: selectedAdAccount.accountName,
          currency: selectedAdAccount.currency,
          encryptedAccessToken,
          tokenExpiresAt: selectedAdAccount.tokenExpiresAt,
          status: 'connected',
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    if (!account) {
      throw new Error('Ad account was not persisted.');
    }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw createServiceError('Ad account is already connected to this workspace.', 409);
    }

    throw error;
  }

  return {
    id: account._id.toString(),
    workspace: account.workspace,
    platform: account.platform,
    adAccountId: account.adAccountId,
    accountName: account.accountName,
    currency: account.currency,
    tokenExpiresAt: account.tokenExpiresAt,
    status: account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export interface AdAccountConnectionStatus {
  id: string;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
  currency?: string;
  tokenExpiresAt?: Date;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: Date;
  updatedAt: Date;
}

/**
 * List all ad account connections for a workspace.
 */
export async function getAdAccountConnectionStatuses(
  workspaceId: string
): Promise<AdAccountConnectionStatus[]> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace context.', 400);
  }

  const accounts = await AdAccount.find({ workspace: workspaceId });

  return accounts.map((account) => ({
    id: account._id.toString(),
    platform: account.platform,
    adAccountId: account.adAccountId,
    accountName: account.accountName,
    currency: account.currency,
    tokenExpiresAt: account.tokenExpiresAt,
    status:
      account.status === 'connected' && account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now()
        ? 'expired'
        : account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }));
}

/**
 * Disconnect an ad account from the workspace. Its campaigns stay; its token does not.
 */
export async function disconnectAdAccount(
  adAccountId: string,
  workspaceId: string
): Promise<void> {
  if (!Types.ObjectId.isValid(workspaceId) || !Types.ObjectId.isValid(adAccountId)) {
    throw createServiceError('Invalid ad account or workspace context.', 400);
  }

  const result = await AdAccount.updateOne(
    { _id: adAccountId, workspace: workspaceId },
    { $set: { status: 'disconnected' }, $unset: { encryptedAccessToken: 1, tokenExpiresAt: 1 } }
  );

  if (result.matchedCount === 0) {
    throw createServiceError('Ad account not found or not accessible.', 404);
  }
}
