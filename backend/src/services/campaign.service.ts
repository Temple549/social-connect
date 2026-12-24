import { Types } from 'mongoose';
import { ConflictError, NotFoundError } from '../errors';
import { AdAccount, IAdAccount } from '../models/AdAccount';
import { AdCampaign, IAdCampaign } from '../models/AdCampaign';
import { describePage, Page, PageRequest } from '../utils/pagination';
import { decryptToken } from './meta.service';
import { metaRequest, MetaRequestError, listIn, readMetaList } from './meta-request';

const CAMPAIGNS_PER_PAGE = 100;
const MAX_CAMPAIGN_PAGES = 20;

type StoredAdAccount = IAdAccount & { _id: Types.ObjectId };
export type StoredCampaign = IAdCampaign & { _id: Types.ObjectId };

/** Run a Meta call with an ad account of this workspace. */
async function withAdAccount<T>(
  filter: { _id: string } | { adAccountId: string },
  workspaceId: string,
  work: (account: StoredAdAccount, accessToken: string) => Promise<T>
): Promise<T> {
  const account = await AdAccount.findOne({ ...filter, workspace: workspaceId })
    .select('+encryptedAccessToken')
    .lean<StoredAdAccount>();
  if (!account) {
    throw new NotFoundError('Ad account not found in this workspace.', 'AdAccount');
  }
  const expired = account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now();
  if (account.status !== 'connected' || expired || !account.encryptedAccessToken) {
    throw new ConflictError('This ad account is not connected any more. Connect it again.');
  }

  try {
    return await work(account, decryptToken(account.encryptedAccessToken));
  } catch (error) {
    if (error instanceof MetaRequestError && error.reason === 'reconnect') {
      await AdAccount.updateOne({ _id: account._id, status: 'connected' }, { $set: { status: 'expired' } });
    }
    throw error;
  }
}

/** Accounts connected before R4 have no currency yet. Amounts mean nothing without it. */
async function currencyOf(account: StoredAdAccount, accessToken: string): Promise<string | undefined> {
  if (account.currency) return account.currency;
  const { currency } = await metaRequest({
    path: `/${account.adAccountId}`,
    query: { fields: 'currency' },
    accessToken,
  });
  if (typeof currency !== 'string') return undefined;
  await AdAccount.updateOne({ _id: account._id }, { $set: { currency } });
  return currency;
}

const textIn = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
function dateIn(value: unknown): Date | undefined {
  const date = typeof value === 'string' ? new Date(value) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}
/** Meta sends numbers as text. A missing one stays missing. */
function numberIn(value: unknown): number | undefined {
  const number = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  return value === '' || !Number.isFinite(number) ? undefined : number;
}

/** Copy the campaigns of an ad account into the workspace. Returns how many there are. */
export async function syncCampaigns(adAccountId: string, workspaceId: string): Promise<number> {
  return withAdAccount({ _id: adAccountId }, workspaceId, async (account, accessToken) => {
    const { items } = await readMetaList({
      path: `/${account.adAccountId}/campaigns`,
      query: { fields: 'id,name,status,objective,start_time,stop_time', limit: String(CAMPAIGNS_PER_PAGE) },
      accessToken,
      maxPages: MAX_CAMPAIGN_PAGES,
    });
    const campaigns = items.filter(({ id }) => typeof id === 'string');
    const lastSyncedAt = new Date();
    if (campaigns.length > 0) {
      await AdCampaign.bulkWrite(
        campaigns.map((campaign) => ({
          updateOne: {
            filter: {
              workspace: account.workspace,
              adAccountId: account.adAccountId,
              campaignId: campaign.id as string,
            },
            update: {
              $set: {
                name: textIn(campaign.name) ?? 'Unnamed campaign',
                status: textIn(campaign.status) ?? 'UNKNOWN',
                objective: textIn(campaign.objective),
                startTime: dateIn(campaign.start_time),
                endTime: dateIn(campaign.stop_time),
                lastSyncedAt,
              },
            },
            upsert: true,
          },
        })),
        { ordered: false }
      );
    }
    return campaigns.length;
  });
}

/** List stored campaigns, optionally of one ad account. */
export async function listCampaigns(
  workspaceId: string,
  pageRequest: PageRequest,
  adAccountId?: string
): Promise<Page<StoredCampaign>> {
  const filter: { workspace: Types.ObjectId; adAccountId?: string } = {
    workspace: new Types.ObjectId(workspaceId),
  };
  if (adAccountId) {
    const account = await AdAccount.findOne({ _id: adAccountId, workspace: workspaceId }).lean();
    if (!account) {
      throw new NotFoundError('Ad account not found in this workspace.', 'AdAccount');
    }
    filter.adAccountId = account.adAccountId;
  }

  const [items, total] = await Promise.all([
    AdCampaign.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((pageRequest.page - 1) * pageRequest.limit)
      .limit(pageRequest.limit)
      .lean<StoredCampaign[]>(),
    AdCampaign.countDocuments(filter),
  ]);
  return { items, pagination: describePage(pageRequest, total) };
}

export interface CampaignPerformance {
  campaignId: string;
  dateStart: Date;
  dateStop: Date;
  impressions?: number;
  clicks?: number;
  spend?: number;
  currency?: string;
  reach?: number;
}

/** Read a campaign's results for a date range from Meta. */
export async function getCampaignInsights(
  campaignId: string,
  workspaceId: string,
  dateStart: Date,
  dateStop: Date
): Promise<CampaignPerformance> {
  const campaign = await AdCampaign.findOne({ _id: campaignId, workspace: workspaceId }).lean();
  if (!campaign) {
    throw new NotFoundError('Campaign not found in this workspace.', 'AdCampaign');
  }

  return withAdAccount({ adAccountId: campaign.adAccountId }, workspaceId, async (account, accessToken) => {
    const [body, currency] = await Promise.all([
      metaRequest({
        path: `/${campaign.campaignId}/insights`,
        query: {
          fields: 'impressions,clicks,spend,reach',
          time_range: JSON.stringify({
            since: dateStart.toISOString().slice(0, 10),
            until: dateStop.toISOString().slice(0, 10),
          }),
        },
        accessToken,
      }),
      currencyOf(account, accessToken),
    ]);
    const result = listIn(body).items[0] ?? {};
    return {
      campaignId: campaign.campaignId,
      dateStart,
      dateStop,
      impressions: numberIn(result.impressions),
      clicks: numberIn(result.clicks),
      spend: numberIn(result.spend),
      currency,
      reach: numberIn(result.reach),
    };
  });
}
