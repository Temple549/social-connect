import { apiRequest } from './client';
import { Campaign, CampaignInsights, AdAccount } from '@/types/api';

export async function getAdAccounts(token: string): Promise<{ adAccounts: AdAccount[] }> {
  return apiRequest<{ adAccounts: AdAccount[] }>('/social-accounts/ad-accounts', {
    method: 'GET',
    token,
  });
}

export async function syncCampaigns(adAccountId: string, token: string): Promise<{ message: string; syncedCount: number }> {
  return apiRequest<{ message: string; syncedCount: number }>('/campaigns/sync', {
    method: 'POST',
    body: JSON.stringify({ adAccountId }),
    headers: {
      'Content-Type': 'application/json',
    },
    token,
  });
}

export async function getCampaigns(adAccountId: string | undefined, token: string): Promise<{ campaigns: Campaign[] }> {
  const endpoint = adAccountId ? `/campaigns?adAccountId=${adAccountId}` : '/campaigns';
  return apiRequest<{ campaigns: Campaign[] }>(endpoint, {
    method: 'GET',
    token,
  });
}

export async function getCampaignInsights(
  campaignId: string,
  dateStart: string,
  dateStop: string,
  token: string
): Promise<{ insights: CampaignInsights }> {
  return apiRequest<{ insights: CampaignInsights }>(
    `/campaigns/${campaignId}/insights?dateStart=${dateStart}&dateStop=${dateStop}`,
    {
      method: 'GET',
      token,
    }
  );
}
