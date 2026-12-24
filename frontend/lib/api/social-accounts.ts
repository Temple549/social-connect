import type { MetaDiscovery, Platform, SocialAccount } from '@/types/api';
import { endpoints, request } from './client';

export async function getMetaAccounts(token: string): Promise<SocialAccount[]> {
  return (await request(endpoints.listSocialAccounts, { token })).data;
}

/** `rerequest` asks again for permissions the person declined before. */
export async function initiateMetaConnect(
  token: string,
  options: { rerequest?: boolean } = {}
): Promise<{ url: string }> {
  const query = options.rerequest ? { rerequest: 'true' as const } : undefined;
  return (await request(endpoints.connectMeta, { token, query })).data;
}

export async function initiateMetaAdsConnect(token: string): Promise<{ url: string }> {
  return (await request(endpoints.connectMetaAds, { token })).data;
}

export async function completeMetaConnect(
  body: { code: string; state: string },
  token: string
): Promise<MetaDiscovery> {
  return (await request(endpoints.completeMetaConnection, { token, body })).data;
}

export async function selectMetaAccount(
  body: { connectionId: string; pageId: string; platform: Platform },
  token: string
): Promise<SocialAccount> {
  return (await request(endpoints.selectSocialAccount, { token, body })).data;
}

/** `adAccountId` is Meta's ID from the discovery response. */
export async function selectAdAccount(
  body: { connectionId: string; adAccountId: string },
  token: string
) {
  return (await request(endpoints.selectAdAccount, { token, body })).data;
}

/** Ask Meta whether the connection still works. */
export async function verifyMetaAccount(accountId: string, token: string): Promise<SocialAccount> {
  return (await request(endpoints.verifySocialAccount, { token, params: { accountId } })).data;
}

export async function disconnectMetaAccount(
  accountId: string,
  token: string
): Promise<{ message: string }> {
  return (await request(endpoints.disconnectSocialAccount, { token, params: { accountId } })).data;
}
