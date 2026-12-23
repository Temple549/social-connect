import { Types } from 'mongoose';
import env from '../config/env';
import { log } from '../config/logger';
import { AdAccount } from '../models/AdAccount';
import { AdCampaign } from '../models/AdCampaign';
import { AdCampaignMetric } from '../models/AdCampaignMetric';
import { decryptToken } from './meta.service';
import { describePage, Page, PageRequest } from '../utils/pagination';

const META_GRAPH_HOST = 'https://graph.facebook.com';

function createServiceError(message: string, status = 502): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

async function getMetaJson<T>(url: URL, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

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

interface MetaCampaignResponse {
  id: string;
  name: string;
  status: string;
  objective?: string;
  start_time?: string;
  stop_time?: string;
}

interface MetaInsightResponse {
  impressions?: string;
  clicks?: string;
  spend?: string;
  reach?: string;
  date_start?: string;
  date_stop?: string;
}

/**
 * Retrieve campaigns from Meta Ads API.
 * Workspace-scoped via adAccountId verification.
 */
export async function getCampaignsFromMeta(
  adAccountId: string,
  workspaceId: string
): Promise<Array<{
  campaignId: string;
  name: string;
  status: string;
  objective?: string;
  startTime?: Date;
  endTime?: Date;
}>> {
  if (!Types.ObjectId.isValid(workspaceId) || !Types.ObjectId.isValid(adAccountId)) {
    throw createServiceError('Invalid workspace or ad account context.', 400);
  }

  // Verify the ad account belongs to the workspace and retrieve access token
  const adAccount = await AdAccount.findOne({
    _id: adAccountId,
    workspace: workspaceId,
    status: 'connected',
  }).select('+encryptedAccessToken');

  if (!adAccount) {
    throw createServiceError('Ad account not found or not accessible.', 404);
  }

  // Decrypt token
  const accessToken = decryptToken(adAccount.encryptedAccessToken);

  const url = new URL(`${META_GRAPH_HOST}/${env.META_API_VERSION}/${adAccount.adAccountId}/campaigns`);
  url.search = new URLSearchParams({
    fields: 'id,name,status,objective,start_time,stop_time',
    limit: '100',
  }).toString();

  const response = await getMetaJson<{ data?: MetaCampaignResponse[] }>(url, accessToken);

  return (response.data ?? []).map((campaign) => ({
    campaignId: campaign.id,
    name: campaign.name,
    status: campaign.status,
    objective: campaign.objective,
    startTime: campaign.start_time ? new Date(campaign.start_time) : undefined,
    endTime: campaign.stop_time ? new Date(campaign.stop_time) : undefined,
  }));
}

/**
 * Sync campaigns to the database.
 * Creates or updates campaign records with workspace isolation.
 */
export async function syncCampaigns(
  adAccountId: string,
  workspaceId: string
): Promise<number> {
  if (!Types.ObjectId.isValid(workspaceId) || !Types.ObjectId.isValid(adAccountId)) {
    throw createServiceError('Invalid workspace or ad account context.', 400);
  }

  const campaigns = await getCampaignsFromMeta(adAccountId, workspaceId);

  // Verify ad account still belongs to workspace
  const adAccount = await AdAccount.findOne({
    _id: adAccountId,
    workspace: workspaceId,
  });

  if (!adAccount) {
    throw createServiceError('Ad account not found during sync.', 404);
  }

  let syncedCount = 0;

  for (const campaign of campaigns) {
    await AdCampaign.findOneAndUpdate(
      {
        workspace: new Types.ObjectId(workspaceId),
        adAccountId: adAccount.adAccountId,
        campaignId: campaign.campaignId,
      },
      {
        $set: {
          name: campaign.name,
          status: campaign.status,
          objective: campaign.objective,
          startTime: campaign.startTime,
          endTime: campaign.endTime,
          lastSyncedAt: new Date(),
        },
      },
      {
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );
    syncedCount++;
  }

  return syncedCount;
}

/**
 * List campaigns for a workspace.
 * Filtered by ad account if provided.
 */
export async function listCampaigns(
  workspaceId: string,
  pageRequest: PageRequest,
  adAccountId?: string
): Promise<Page<{
  id: string;
  campaignId: string;
  name: string;
  status: string;
  objective?: string;
  startTime?: Date;
  endTime?: Date;
  lastSyncedAt?: Date;
}>> {
  if (!Types.ObjectId.isValid(workspaceId)) {
    throw createServiceError('Invalid workspace context.', 400);
  }

  const filter: {
    workspace: Types.ObjectId;
    adAccountId?: string;
  } = {
    workspace: new Types.ObjectId(workspaceId),
  };

  if (adAccountId) {
    // Verify the ad account belongs to the workspace
    const adAccount = await AdAccount.findOne({
      _id: adAccountId,
      workspace: workspaceId,
    });

    if (!adAccount) {
      throw createServiceError('Ad account not found or not accessible.', 404);
    }

    filter.adAccountId = adAccount.adAccountId;
  }

  const [campaigns, total] = await Promise.all([
    AdCampaign.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((pageRequest.page - 1) * pageRequest.limit)
      .limit(pageRequest.limit),
    AdCampaign.countDocuments(filter),
  ]);

  const items = campaigns.map((campaign) => ({
    id: campaign._id.toString(),
    campaignId: campaign.campaignId,
    name: campaign.name,
    status: campaign.status,
    objective: campaign.objective,
    startTime: campaign.startTime,
    endTime: campaign.endTime,
    lastSyncedAt: campaign.lastSyncedAt,
  }));
  return { items, pagination: describePage(pageRequest, total) };
}

/**
 * Retrieve campaign insights/metrics from Meta.
 * Date range is bounded to prevent excessive data retrieval.
 */
export async function getCampaignInsights(
  campaignId: string,
  workspaceId: string,
  dateStart: Date,
  dateStop: Date
): Promise<{
  campaignId: string;
  dateStart: Date;
  dateStop: Date;
  impressions?: number;
  clicks?: number;
  spend?: number;
  reach?: number;
}> {
  if (!Types.ObjectId.isValid(workspaceId) || !Types.ObjectId.isValid(campaignId)) {
    throw createServiceError('Invalid workspace or campaign context.', 400);
  }

  // Verify campaign belongs to workspace
  const campaign = await AdCampaign.findOne({
    _id: campaignId,
    workspace: workspaceId,
  });

  if (!campaign) {
    throw createServiceError('Campaign not found or not accessible.', 404);
  }

  // Get ad account and access token
  const adAccount = await AdAccount.findOne({
    workspace: workspaceId,
    adAccountId: campaign.adAccountId,
    status: 'connected',
  }).select('+encryptedAccessToken');

  if (!adAccount) {
    throw createServiceError('Ad account for this campaign is not connected.', 404);
  }

  const accessToken = decryptToken(adAccount.encryptedAccessToken);

  const url = new URL(
    `${META_GRAPH_HOST}/${env.META_API_VERSION}/${campaign.campaignId}/insights`
  );
  url.search = new URLSearchParams({
    fields: 'impressions,clicks,spend,reach',
    time_range: JSON.stringify({
      since: dateStart.toISOString().split('T')[0],
      until: dateStop.toISOString().split('T')[0],
    }),
  }).toString();

  const response = await getMetaJson<{ data?: MetaInsightResponse[] }>(url, accessToken);
  const insight = response.data?.[0];

  return {
    campaignId: campaign.campaignId,
    dateStart,
    dateStop,
    impressions: insight?.impressions ? parseInt(insight.impressions, 10) : undefined,
    clicks: insight?.clicks ? parseInt(insight.clicks, 10) : undefined,
    spend: insight?.spend ? parseFloat(insight.spend) : undefined,
    reach: insight?.reach ? parseInt(insight.reach, 10) : undefined,
  };
}
