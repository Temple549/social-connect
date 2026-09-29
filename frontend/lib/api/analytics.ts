import { apiRequest } from './client';
import { Metric } from '@/types/api';

export interface MetricsQuery {
  platform?: 'facebook' | 'instagram';
  contentId?: string;
}

export async function getMetrics(query: MetricsQuery, token: string): Promise<Metric[]> {
  const params = new URLSearchParams();
  if (query.platform) params.append('platform', query.platform);
  if (query.contentId) params.append('contentId', query.contentId);

  const queryString = params.toString();
  const endpoint = `/analytics/metrics${queryString ? `?${queryString}` : ''}`;

  return apiRequest<Metric[]>(endpoint, {
    method: 'GET',
    token,
  });
}

export async function getContentInsights(
  contentId: string,
  platform: 'facebook' | 'instagram',
  token: string
): Promise<Metric[]> {
  return apiRequest<Metric[]>(`/content/${contentId}/insights?platform=${platform}`, {
    method: 'GET',
    token,
  });
}
