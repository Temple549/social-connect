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
import { SocialAccount } from '../models/SocialAccount';

const META_AUTH_HOST = 'https://www.facebook.com';
const META_GRAPH_HOST = 'https://graph.facebook.com';
const META_STATE_TTL_SECONDS = 10 * 60;

export type MetaOAuthPurpose = 'social' | 'ads';

export interface MetaOAuthState {
  userId: string;
  workspaceId: string;
  nonce: string;
  expiresAt: number;
  purpose: MetaOAuthPurpose;
}

export interface MetaUserToken {
  accessToken: string;
  tokenType?: string;
  expiresIn?: number;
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
  instagramAccount: MetaInstagramAccount | null;
}

export interface CreatedSocialAccount {
  id: string;
  workspace: Types.ObjectId;
  platform: 'facebook' | 'instagram';
  platformAccountId: string;
  accountName: string;
  pageId: string;
  tokenExpiresAt?: Date;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: Date;
  updatedAt: Date;
}

export interface MetaConnectionStatus {
  id: string;
  platform: 'facebook' | 'instagram';
  platformAccountId: string;
  accountName: string;
  pageId: string;
  tokenExpiresAt?: Date;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: Date;
  updatedAt: Date;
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
  purpose: MetaOAuthPurpose = 'social'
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
  };
  const payload = Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
  const signedState = `${payload}.${signStatePayload(payload)}`;

  await MetaOAuthStateModel.create({
    user: new Types.ObjectId(userId),
    workspace: new Types.ObjectId(workspaceId),
    stateHash: hashState(signedState),
    expiresAt: new Date(state.expiresAt * 1000),
  });

  return signedState;
}

export async function verifyMetaOAuthState(state: string): Promise<MetaOAuthState> {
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
    throw createServiceError('Invalid or expired Meta OAuth state.', 400);
  }
}

export function buildMetaAuthorizationUrl(
  state: string,
  permissions: string[]
): string {
  const url = new URL(`${META_AUTH_HOST}/${env.META_API_VERSION}/dialog/oauth`);
  url.search = new URLSearchParams({
    client_id: env.META_APP_ID,
    redirect_uri: env.META_OAUTH_REDIRECT_URI,
    state,
    response_type: 'code',
    scope: permissions.join(','),
  }).toString();
  return url.toString();
}

async function getMetaJson<T>(url: URL, accessToken?: string): Promise<T> {
  const response = await fetch(url, accessToken
    ? { headers: { Authorization: `Bearer ${accessToken}` } }
    : undefined);
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw createServiceError('Meta returned an invalid response.');
  }

  if (!response.ok) {
    // Meta's own text can hold account details, so it is neither logged nor returned.
    const provider = (parsed as { error?: { code?: unknown; type?: unknown } } | null)?.error;
    log.warn('Meta request failed', {
      httpStatus: response.status,
      providerCode: provider?.code,
      providerType: provider?.type,
    });
    throw createServiceError(
      'Meta did not accept the request.',
      response.status >= 400 && response.status < 500 ? 400 : 502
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

export async function getManagedPages(userAccessToken: string): Promise<MetaManagedPage[]> {
  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/me/accounts`);
  url.search = new URLSearchParams({
    fields: 'id,name,access_token,tasks,instagram_business_account',
  }).toString();

  const response = await getMetaJson<{ data?: Array<{
    id: string;
    name: string;
    access_token: string;
    tasks?: string[];
    instagram_business_account?: { id: string };
  }> }>(url, userAccessToken);

  return (response.data ?? []).map((page) => ({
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

  return getMetaJson<MetaInstagramAccount>(url, page.accessToken);
}

export async function createPendingMetaConnection(
  userId: string,
  workspaceId: string,
  userAccessToken: string,
  pages: PendingMetaPage[]
): Promise<string> {
  const connection = await MetaOAuthConnection.create({
    user: new Types.ObjectId(userId),
    workspace: new Types.ObjectId(workspaceId),
    encryptedUserAccessToken: encryptToken(userAccessToken),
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

  const page = await getMetaJson<{
    id?: string;
    name?: string;
    access_token?: string;
    expires_at?: number;
    instagram_business_account?: { id: string };
  }>(pageUrl, userAccessToken);

  if (page.id !== pageId) {
    throw createServiceError('Meta returned a different Page than the one selected.', 502);
  }

  if (!page.access_token) {
    throw createServiceError('Meta did not return a Page access token.');
  }

  const tokenExpiresAt =
    typeof page.expires_at === 'number' && Number.isFinite(page.expires_at)
      ? new Date(page.expires_at * 1000)
      : undefined;

  const instagramAccount = await getInstagramAccountFromPage({
    id: page.id ?? pageId,
    name: page.name ?? storedPage.pageName,
    accessToken: page.access_token,
    instagramBusinessAccount: page.instagram_business_account,
  });

  if (platform === 'instagram' && !instagramAccount) {
    throw createServiceError('The selected Page has no linked Instagram account.', 404);
  }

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
      pageAccessToken: page.access_token,
      tokenExpiresAt,
      instagramAccount: selectedInstagramAccount,
    };
  }

  return {
    platform,
    platformAccountId: page.id ?? pageId,
    accountName: page.name ?? storedPage.pageName,
    pageId,
    pageAccessToken: page.access_token,
    tokenExpiresAt,
    instagramAccount,
  };
}

export async function createSocialAccount(
  workspaceId: string,
  selectedAccount: SelectedMetaAccount
): Promise<CreatedSocialAccount> {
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
          tokenExpiresAt: selectedAccount.tokenExpiresAt,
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

  return {
    id: account._id.toString(),
    workspace: account.workspace,
    platform: account.platform,
    platformAccountId: account.platformAccountId,
    accountName: account.accountName,
    pageId: account.pageId,
    tokenExpiresAt: account.tokenExpiresAt,
    status: account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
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
  const now = Date.now();

  return accounts.map((account) => ({
    id: account._id.toString(),
    platform: account.platform,
    platformAccountId: account.platformAccountId,
    accountName: account.accountName,
    pageId: account.pageId,
    tokenExpiresAt: account.tokenExpiresAt,
    status:
      account.status === 'connected' &&
      account.tokenExpiresAt !== undefined &&
      account.tokenExpiresAt.getTime() <= now
        ? 'expired'
        : account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }));
}

// ========== Ad Account Discovery ==========

export interface MetaAdAccount {
  id: string;
  name: string;
  accountId: string;
}

/**
 * Retrieve ad accounts accessible to the user.
 * Requires `ads_read` permission.
 */
export async function getAdAccounts(userAccessToken: string): Promise<MetaAdAccount[]> {
  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/me/adaccounts`);
  url.search = new URLSearchParams({
    fields: 'id,name,account_id',
  }).toString();

  const response = await getMetaJson<{
    data?: Array<{
      id: string;
      name?: string;
      account_id?: string;
    }>;
  }>(url, userAccessToken);

  return (response.data ?? []).map((account) => ({
    id: account.id,
    name: account.name ?? 'Unnamed Ad Account',
    accountId: account.account_id ?? account.id,
  }));
}

export interface SelectedAdAccount {
  adAccountId: string;
  accountName: string;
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
    userAccessToken,
    tokenExpiresAt: undefined, // Meta user tokens don't expire by default unless short-lived
  };
}

export interface CreatedAdAccount {
  id: string;
  workspace: Types.ObjectId;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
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
    tokenExpiresAt: account.tokenExpiresAt,
    status: account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

/**
 * Get ad account access token for authorized operations.
 * Workspace-scoped.
 */
export async function getAdAccountAccessToken(
  adAccountId: string,
  workspaceId: string
): Promise<string> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace context.', 400);
  }

  const account = await AdAccount.findOne({
    _id: adAccountId,
    workspace: workspaceId,
    status: 'connected',
  }).select('+encryptedAccessToken');

  if (!account) {
    throw createServiceError('Ad account not found or not accessible.', 404);
  }

  return decryptToken(account.encryptedAccessToken);
}

export interface AdAccountConnectionStatus {
  id: string;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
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
    tokenExpiresAt: account.tokenExpiresAt,
    status: account.status,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  }));
}

/**
 * Disconnect an ad account from the workspace.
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
    { $set: { status: 'disconnected' } }
  );

  if (result.matchedCount === 0) {
    throw createServiceError('Ad account not found or not accessible.', 404);
  }
}
