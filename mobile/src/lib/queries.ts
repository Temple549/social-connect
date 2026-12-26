import { infiniteQueryOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import * as api from './api';
import { MAX_PAGE_SIZE, type Content, type ContentStatus, type Platform, type Publication } from './contracts';
import { dayAfter, startOfDay } from './contracts/zoned-time';

const POLL_MS = 10_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** The link to a new post is saved shortly after the post itself. */
const LINK_WAIT_MS = 60_000;

const nextPage = ({ pagination }: { pagination: { page: number; totalPages: number } }) =>
  pagination.page < pagination.totalPages ? pagination.page + 1 : undefined;

export const contentPages = (status?: ContentStatus) =>
  infiniteQueryOptions({
    queryKey: ['content', 'pages', status ?? 'all'],
    queryFn: ({ pageParam }) => api.listContent({ status, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });

/** One page of posts with a status, newest first. */
export const contentWith = (status: ContentStatus, limit: number = MAX_PAGE_SIZE) =>
  queryOptions({
    queryKey: ['content', 'with', status, limit],
    queryFn: () => api.listContent({ status, limit }),
  });

/** When to look at a post again: often while it is going out, and once its time comes. */
function nextLook({ status, scheduledAt }: Pick<Content, 'status' | 'scheduledAt'>): number | false {
  if (status === 'queued' || status === 'publishing') return POLL_MS;
  if (status !== 'scheduled' || !scheduledAt) return false;
  return Math.min(Math.max(Date.parse(scheduledAt) - Date.now(), POLL_MS), HOUR_MS);
}

export const contentDetail = (id: string) =>
  queryOptions({
    queryKey: ['content', 'detail', id],
    queryFn: () => api.getContent(id),
    // What can be done with a post depends on this, so opening it always checks.
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data ? nextLook(state.data) : false),
  });

function isExpectingNews({ status, platformUrl, publishedAt }: Publication): boolean {
  if (status === 'published') {
    return !platformUrl && !!publishedAt && Date.now() - Date.parse(publishedAt) < LINK_WAIT_MS;
  }
  return status === 'queued' || status === 'publishing';
}

export const publicationsFor = (id: string) =>
  queryOptions({
    queryKey: ['publications', id],
    queryFn: () => api.listPublications(id),
    staleTime: 0,
    refetchInterval: ({ state }) => (state.data?.some(isExpectingNews) ? POLL_MS : false),
  });

export const workspace = queryOptions({
  queryKey: ['workspace'],
  queryFn: api.getWorkspace,
  staleTime: 5 * 60_000,
});

/** Posts due on these days, which are days in `zone`. */
export const calendarOf = (zone: string, days: string[]) =>
  queryOptions({
    queryKey: ['calendar', zone, days[0]],
    queryFn: () =>
      api.getCalendar(startOfDay(zone, days[0]), startOfDay(zone, dayAfter(days[days.length - 1]))),
    refetchInterval: MINUTE_MS,
  });

/** Coming back to the home screen always shows the present state. */
export const dashboard = queryOptions({
  queryKey: ['dashboard'],
  queryFn: api.getDashboard,
  staleTime: 0,
  refetchInterval: MINUTE_MS,
  refetchOnWindowFocus: 'always',
});

export const account = queryOptions({
  queryKey: ['account'],
  queryFn: api.getAccount,
  staleTime: 0,
});

export const notifications = queryOptions({
  queryKey: ['notifications'],
  queryFn: api.getNotifications,
  refetchInterval: MINUTE_MS,
  refetchOnWindowFocus: 'always',
});

export const mediaFor = (id: string) =>
  queryOptions({
    queryKey: ['media', id],
    queryFn: () => api.listMedia(id),
    staleTime: 5 * 60_000,
  });

export const accounts = queryOptions({ queryKey: ['accounts'], queryFn: api.listAccounts });

export const adAccounts = queryOptions({ queryKey: ['ad-accounts'], queryFn: api.listAdAccounts });

export const commentsFor = (id: string, platform: Platform) =>
  infiniteQueryOptions({
    queryKey: ['comments', id, platform],
    queryFn: ({ pageParam }) => api.listComments(id, { platform, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: nextPage,
  });

export const metricsSummary = queryOptions({
  queryKey: ['metrics-summary'],
  queryFn: api.getMetricsSummary,
});

export const insightsFor = (id: string, platform: Platform) =>
  queryOptions({
    queryKey: ['insights', id, platform],
    queryFn: () => api.getContentInsights(id, platform),
    staleTime: 5 * 60_000,
  });

export const campaignsFor = (adAccountId: string) =>
  queryOptions({
    queryKey: ['campaigns', adAccountId],
    queryFn: () => api.listCampaigns(adAccountId),
  });

/** Everything on screen about one post, plus the lists it appears in. */
export function invalidateContent(client: QueryClient, id: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['content'] }),
    client.invalidateQueries({ queryKey: ['calendar'] }),
    client.invalidateQueries({ queryKey: notifications.queryKey }),
    client.invalidateQueries({ queryKey: dashboard.queryKey }),
    client.invalidateQueries({ queryKey: ['media', id] }),
    client.invalidateQueries({ queryKey: ['publications', id] }),
  ]);
}

export function invalidateAccounts(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: accounts.queryKey }),
    client.invalidateQueries({ queryKey: adAccounts.queryKey }),
    client.invalidateQueries({ queryKey: notifications.queryKey }),
    client.invalidateQueries({ queryKey: dashboard.queryKey }),
  ]);
}

/** Asked at the start, and again after a longer break. */
export const appRequirements = queryOptions({
  queryKey: ['app-requirements'],
  queryFn: api.getAppRequirements,
  staleTime: 6 * HOUR_MS,
  gcTime: Infinity,
});
