'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { getContentInsights } from '@/lib/api/analytics';
import { getToken } from '@/lib/auth/session';
import { usePublishedPlatforms } from '@/lib/hooks/usePublishedPlatforms';
import { MetricGrid } from './MetricGrid';
import { PlatformTabs } from './PlatformTabs';

export function ContentInsights({ contentId }: { contentId: string }) {
  const token = getToken();
  const { platforms, selected, select } = usePublishedPlatforms(contentId);

  const { data: readings, isLoading, error, refetch } = useQuery({
    queryKey: ['content-insights', contentId, selected],
    queryFn: () => getContentInsights(contentId, selected!, token!),
    enabled: !!token && !!selected,
  });

  if (!selected) return null;

  return (
    <div className="border-t border-gray-200 pt-4">
      <h3 className="mb-3 text-sm font-medium text-gray-700">Performance Insights</h3>
      <PlatformTabs platforms={platforms} selected={selected} onSelect={select} />
      {isLoading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      )}
      {error && <ErrorMessage message={error.message} onRetry={() => refetch()} />}
      {readings && <MetricGrid platform={selected} readings={readings} />}
    </div>
  );
}
