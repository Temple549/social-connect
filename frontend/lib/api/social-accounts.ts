import { apiRequest } from './client';
import { SocialAccount } from '@/types/api';

export interface MetaConnectionStatus {
  accounts: SocialAccount[];
}

export async function getMetaAccounts(token: string): Promise<MetaConnectionStatus> {
  return apiRequest<MetaConnectionStatus>('/social-accounts/meta', {
    method: 'GET',
    token,
  });
}

export async function initiateMetaConnect(token: string): Promise<{ url: string }> {
  return apiRequest<{ url: string }>('/social-accounts/meta/connect', {
    method: 'GET',
    token,
  });
}

export async function initiateMetaAdsConnect(token: string): Promise<{ url: string }> {
  return apiRequest<{ url: string }>('/social-accounts/meta/connect-ads', {
    method: 'GET',
    token,
  });
}

export async function disconnectMetaAccount(accountId: string, token: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/social-accounts/meta/${accountId}`, {
    method: 'DELETE',
    token,
  });
}
