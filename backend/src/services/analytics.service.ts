import { Types } from 'mongoose';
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
