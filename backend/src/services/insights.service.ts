import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Metric, IMetric } from '../models/Metric';
import { Publication } from '../models/Publication';
import { SocialAccount } from '../models/SocialAccount';
import { getSocialAccountAccessToken } from './meta.service';

const FACEBOOK_METRICS = ['post_engagements', 'post_reactions_by_type_total'] as const;
const INSTAGRAM_METRICS = ['engagement', 'impressions', 'reach'] as const;

type ProviderMetric = {
  name: string;
  period?: string;
  values?: Array<{ value?: unknown; end_time?: unknown }>;
};

function serviceError(message: string, status = 404): Error & { status: number } {
  return Object.assign(new Error(message), { status });
}

function normalizeMetrics(data: unknown): Array<{ name: string; value: number; period: string; measuredAt: Date }> {
  if (!Array.isArray(data)) {
    throw serviceError('Provider returned an invalid insights response.', 502);
  }

  const normalized: Array<{ name: string; value: number; period: string; measuredAt: Date }> = [];
  for (const entry of data) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }

    const metric = entry as ProviderMetric;
    const value = metric.values?.[metric.values.length - 1]?.value;
    if (typeof metric.name !== 'string' || typeof value !== 'number' || !Number.isFinite(value)) {
      continue;
    }

    const endTime = metric.values?.[metric.values.length - 1]?.end_time;
    const measuredAt = typeof endTime === 'string' ? new Date(endTime) : new Date();
    normalized.push({
      name: metric.name,
      value,
      period: typeof metric.period === 'string' ? metric.period : 'lifetime',
      measuredAt: Number.isNaN(measuredAt.getTime()) ? new Date() : measuredAt,
    });
  }

  return normalized;
}

async function fetchProviderInsights(
  platform: 'facebook' | 'instagram',
  platformPostId: string,
  accessToken: string
): Promise<Array<{ name: string; value: number; period: string; measuredAt: Date }>> {
  const metrics = platform === 'facebook' ? FACEBOOK_METRICS : INSTAGRAM_METRICS;
  const url = new URL(`https://graph.facebook.com/${process.env.META_API_VERSION ?? 'v26.0'}/${platformPostId}/insights`);
  url.search = new URLSearchParams({ metric: metrics.join(',') }).toString();
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  const body = await response.text();
  let parsed: unknown;

  try {
    parsed = JSON.parse(body);
  } catch {
    throw serviceError('Provider returned an invalid insights response.', 502);
  }

  if (!response.ok) {
    throw serviceError('Provider insights request failed.', response.status >= 400 && response.status < 500 ? 400 : 502);
  }

  return normalizeMetrics((parsed as { data?: unknown }).data);
}

export async function syncPublicationInsights(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  platform: 'facebook' | 'instagram'
): Promise<IMetric[]> {
  const content = await Content.findOne({ _id: contentId, workspace: workspaceId }).lean();
  if (!content) {
    throw serviceError('Content not found in this workspace.');
  }

  const publication = await Publication.findOne({
    content: contentId,
    workspace: workspaceId,
    platform,
    status: 'published',
  }).lean();
  if (!publication?.platformPostId) {
    throw serviceError(`Published ${platform} content was not found in this workspace.`);
  }

  const account = await SocialAccount.findOne({
    _id: publication.socialAccount,
    workspace: workspaceId,
    platform,
    status: 'connected',
  }).lean();
  if (!account) {
    throw serviceError(`${platform} account not found in this workspace.`);
  }

  const accessToken = await getSocialAccountAccessToken(
    publication.socialAccount.toHexString(),
    workspaceId.toHexString()
  );
  const metrics = await fetchProviderInsights(platform, publication.platformPostId, accessToken);
  const persisted: IMetric[] = [];

  for (const metric of metrics) {
    const saved = await Metric.findOneAndUpdate(
      {
        workspace: workspaceId,
        publication: publication._id,
        name: metric.name,
        measuredAt: metric.measuredAt,
      },
      {
        $set: {
          content: contentId,
          socialAccount: publication.socialAccount,
          platform,
          value: metric.value,
          period: metric.period,
          sourceMetric: metric.name,
        },
        $setOnInsert: { workspace: workspaceId, publication: publication._id, name: metric.name, measuredAt: metric.measuredAt },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    if (saved) {
      persisted.push(saved);
    }
  }

  return persisted;
}