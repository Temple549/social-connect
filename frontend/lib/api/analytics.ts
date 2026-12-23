import type { Metric, Platform } from '@/types/api';
import { endpoints, request } from './client';

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

/** Load recent readings, up to 500. `complete` is false when older ones were left out. */
export async function getMetrics(
  query: { platform?: Platform; contentId?: string },
  token: string
): Promise<{ metrics: Metric[]; complete: boolean }> {
  const metrics: Metric[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, pagination } = await request(endpoints.listMetrics, {
      token,
      query: { ...query, page, limit: PAGE_SIZE },
    });
    metrics.push(...data);
    if (page >= pagination.totalPages) return { metrics, complete: true };
  }
  return { metrics, complete: false };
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
