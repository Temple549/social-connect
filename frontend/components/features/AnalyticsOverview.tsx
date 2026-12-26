'use client';

import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { PLATFORM_ICONS, PLATFORM_NAMES } from '@/lib/platforms';
import { getMetricsSummary } from '@/lib/api/analytics';
import { getToken } from '@/lib/auth/session';
import { MetricGrid } from './MetricGrid';

export function AnalyticsOverview() {
  const token = getToken();
  const { format } = useTimeZone();
  const { data: totals, isLoading, error, refetch } = useQuery({
    queryKey: ['metrics-summary'],
    queryFn: () => getMetricsSummary(token!),
    enabled: !!token,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }
  if (error) {
    return <ErrorMessage message={error.message} onRetry={() => refetch()} />;
  }
  if (!totals || totals.length === 0) {
    return (
      <EmptyState
        title="No analytics yet"
        description="Numbers appear here after a post is published and Facebook or Instagram reports on it. This can take up to two days."
      />
    );
  }

  return (
    <div className="space-y-6">
      {(['facebook', 'instagram'] as const).map((platform) => {
        const own = totals.filter((total) => total.platform === platform);
        if (own.length === 0) return null;
        const posts = Math.max(...own.map((total) => total.posts));
        const measuredAt = own.map((total) => total.measuredAt).sort().at(-1)!;
        return (
          <section key={platform} aria-label={PLATFORM_NAMES[platform]} className="rounded-lg bg-white p-6 shadow">
            <h2 className="text-lg font-semibold text-gray-900">
              {PLATFORM_ICONS[platform]} {PLATFORM_NAMES[platform]}
            </h2>
            <p className="mb-4 mt-1 text-sm text-gray-500">
              Total of {posts} {posts === 1 ? 'post' : 'posts'} · updated {format(measuredAt, 'shortDateTime')}
            </p>
            <MetricGrid platform={platform} readings={own} />
          </section>
        );
      })}
    </div>
  );
}
