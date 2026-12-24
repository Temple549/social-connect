import { queryOptions, type QueryClient } from '@tanstack/react-query';
import * as api from './api';
import type { Platform } from './types';

const POLL_MS = 10_000;

export const contentList = queryOptions({ queryKey: ['content'], queryFn: api.listContent });

export const contentDetail = (id: string) =>
  queryOptions({ queryKey: ['content', id], queryFn: () => api.getContent(id) });

export const mediaFor = (id: string) =>
  queryOptions({
    queryKey: ['media', id],
    queryFn: () => api.listMedia(id),
    staleTime: 5 * 60_000,
  });

export const publicationsFor = (id: string) =>
  queryOptions({
    queryKey: ['publications', id],
    queryFn: () => api.listPublications(id),
    // Follow a post while it is on its way out.
    refetchInterval: (query) =>
      query.state.data?.some((item) => item.status === 'pending' || item.status === 'publishing')
        ? POLL_MS
        : false,
  });

export const accounts = queryOptions({ queryKey: ['accounts'], queryFn: api.listAccounts });

export const adAccounts = queryOptions({ queryKey: ['ad-accounts'], queryFn: api.listAdAccounts });

export const commentsFor = (id: string, platform: Platform) =>
  queryOptions({
    queryKey: ['comments', id, platform],
    queryFn: () => api.listComments(id, platform),
  });

export const metrics = queryOptions({ queryKey: ['metrics'], queryFn: api.listMetrics });

export const campaignsFor = (adAccountId: string) =>
  queryOptions({
    queryKey: ['campaigns', adAccountId],
    queryFn: () => api.listCampaigns(adAccountId),
  });

/** Everything on screen about one post, plus the lists it appears in. */
export function invalidateContent(client: QueryClient, id: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['content'] }),
    client.invalidateQueries({ queryKey: ['media', id] }),
    client.invalidateQueries({ queryKey: ['publications', id] }),
  ]);
}
