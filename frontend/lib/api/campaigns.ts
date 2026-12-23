import type { AdAccount, Campaign, CampaignInsights, Pagination } from '@/types/api';
import { endpoints, request } from './client';

export async function getAdAccounts(token: string): Promise<AdAccount[]> {
  return (await request(endpoints.listAdAccounts, { token })).data;
}

/** `adAccountId` is our AdAccount.id, not Meta's act_... ID. */
export async function syncCampaigns(
  adAccountId: string,
  token: string
): Promise<{ message: string; syncedCount: number }> {
  return (await request(endpoints.syncCampaigns, { token, body: { adAccountId } })).data;
}

export async function getCampaigns(
  query: { adAccountId?: string; page?: number },
  token: string
): Promise<{ data: Campaign[]; pagination: Pagination }> {
  return request(endpoints.listCampaigns, { token, query });
}

export async function getCampaignInsights(
  campaignId: string,
  dateStart: string,
  dateStop: string,
  token: string
): Promise<CampaignInsights> {
  return (
    await request(endpoints.getCampaignInsights, {
      token,
      params: { id: campaignId },
      query: { dateStart, dateStop },
    })
  ).data;
}
