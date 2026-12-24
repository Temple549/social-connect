import { useQuery } from '@tanstack/react-query';
import { syncInsights } from './api';
import type { Metric, Platform } from './types';

/** Combines platforms that answered; only fails when none of them did. */
export async function fetchPostInsights(
  contentId: string,
  platforms: Platform[]
): Promise<Metric[]> {
  const results = await Promise.allSettled(
    platforms.map((platform) => syncInsights(contentId, platform))
  );
  const failure = results.find((result) => result.status === 'rejected');
  if (failure && results.every((result) => result.status === 'rejected')) throw failure.reason;
  return results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
}

export function usePostInsights(contentId: string, platforms: Platform[]) {
  return useQuery({
    queryKey: ['insights', contentId, platforms],
    queryFn: () => fetchPostInsights(contentId, platforms),
    staleTime: 5 * 60_000,
  });
}
