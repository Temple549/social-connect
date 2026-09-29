import { Types } from 'mongoose';
import { IMetric, Metric } from '../models/Metric';

const MAX_ANALYTICS_RESULTS = 500;

export async function listMetrics(input: {
  workspaceId: Types.ObjectId;
  platform?: 'facebook' | 'instagram';
  contentId?: Types.ObjectId;
}): Promise<IMetric[]> {
  const query: Record<string, unknown> = { workspace: input.workspaceId };
  if (input.platform) {
    query.platform = input.platform;
  }
  if (input.contentId) {
    query.content = input.contentId;
  }

  return Metric.find(query)
    .sort({ measuredAt: -1, name: 1 })
    .limit(MAX_ANALYTICS_RESULTS)
    .lean();
}