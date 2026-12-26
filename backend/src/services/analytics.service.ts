import { Types } from 'mongoose';
import { POST_METRICS, type Platform } from '../contracts';
import { IMetric, Metric } from '../models/Metric';
import { describePage, Page, PageRequest } from '../utils/pagination';

export async function listMetrics(
  input: {
    workspaceId: Types.ObjectId;
    platform?: 'facebook' | 'instagram';
    contentId?: Types.ObjectId;
  },
  pageRequest: PageRequest
): Promise<Page<IMetric>> {
  const query: Record<string, unknown> = { workspace: input.workspaceId };
  if (input.platform) {
    query.platform = input.platform;
  }
  if (input.contentId) {
    query.content = input.contentId;
  }

  const [items, total] = await Promise.all([
    Metric.find(query)
      .sort({ measuredAt: -1, name: 1, _id: 1 })
      .skip((pageRequest.page - 1) * pageRequest.limit)
      .limit(pageRequest.limit)
      .lean(),
    Metric.countDocuments(query),
  ]);
  return { items, pagination: describePage(pageRequest, total) };
}

export interface MetricTotal {
  platform: Platform;
  name: string;
  value: number;
  posts: number;
  measuredAt: Date;
}

/**
 * Total of each metric per platform. A reading is a running total for its post, so only the
 * newest one of each post counts.
 */
export async function summarizeMetrics(
  workspaceId: Types.ObjectId,
  platform?: Platform
): Promise<MetricTotal[]> {
  const names = Object.values(POST_METRICS).flatMap((metrics) => metrics.map(({ name }) => name));
  return Metric.aggregate<MetricTotal>([
    // Names from before R4 are left out: Meta did not define them.
    { $match: { workspace: workspaceId, name: { $in: names }, ...(platform ? { platform } : {}) } },
    { $sort: { measuredAt: -1 } },
    {
      $group: {
        _id: { publication: '$publication', name: '$name', platform: '$platform' },
        value: { $first: '$value' },
        measuredAt: { $first: '$measuredAt' },
      },
    },
    {
      $group: {
        _id: { name: '$_id.name', platform: '$_id.platform' },
        value: { $sum: '$value' },
        posts: { $sum: 1 },
        measuredAt: { $max: '$measuredAt' },
      },
    },
    { $sort: { '_id.platform': 1, '_id.name': 1 } },
    { $project: { _id: 0, platform: '$_id.platform', name: '$_id.name', value: 1, posts: 1, measuredAt: 1 } },
  ]).allowDiskUse(true);
}
