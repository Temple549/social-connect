import type { Metric, MetricTotal, Platform } from '@/types/api';
import { endpoints, request } from './client';

/** Total of each metric per platform, from the newest reading of every post. */
export async function getMetricsSummary(token: string): Promise<MetricTotal[]> {
  return (await request(endpoints.getMetricsSummary, { token })).data;
}

export async function getContentInsights(
  contentId: string,
  platform: Platform,
  token: string
): Promise<Metric[]> {
  return (
    await request(endpoints.getContentInsights, {
      token,
      params: { id: contentId },
      query: { platform },
    })
  ).data;
}
