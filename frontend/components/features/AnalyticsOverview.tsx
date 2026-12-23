'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { describeMetric, totalsByMetric } from '@/lib/analytics/totals';
import { getMetrics } from '@/lib/api/analytics';
import { MetricCard } from './MetricCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

type Platform = 'all' | 'facebook' | 'instagram';

export function AnalyticsOverview() {
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('all');
  const token = getToken();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics-metrics', selectedPlatform],
    queryFn: () => {
      const query = selectedPlatform !== 'all' ? { platform: selectedPlatform } : {};
      return getMetrics(query, token!);
    },
    enabled: !!token,
  });

  const metrics = data?.metrics;

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorMessage
        message={error instanceof Error ? error.message : 'Failed to load analytics'}
        onRetry={() => refetch()}
      />
    );
  }

  if (!metrics || metrics.length === 0) {
    return (
      <EmptyState
        title="No analytics data"
        description="Analytics will appear here once you have published content with engagement"
      />
    );
  }

  const totals = totalsByMetric(metrics);

  const platformConfig = {
    all: { name: 'All Platforms', icon: '📊' },
    facebook: { name: 'Facebook', icon: '📘' },
    instagram: { name: 'Instagram', icon: '📷' },
  };

  return (
    <div>
      {/* Platform Filter */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Filter by platform
        </label>
        <div className="flex gap-2">
          {(['all', 'facebook', 'instagram'] as Platform[]).map((platform) => {
            const config = platformConfig[platform];
            const isActive = selectedPlatform === platform;

            return (
              <button
                key={platform}
                onClick={() => setSelectedPlatform(platform)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 font-medium text-sm transition-colors ${
                  isActive
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                }`}
              >
                <span>{config.icon}</span>
                {config.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {totals.map(({ name, value }) => {
          const { label, icon } = describeMetric(name);
          return (
            <MetricCard
              key={name}
              title={`Total ${label}`}
              value={value}
              icon={icon}
              platform={selectedPlatform !== 'all' ? selectedPlatform : undefined}
            />
          );
        })}
      </div>
      {data && !data.complete && (
        <p className="mt-4 text-sm text-gray-500">
          Totals use the {metrics.length} most recent readings. Older readings are not included.
        </p>
      )}

      {/* Metrics Table */}
      <div className="mt-8">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Recent Metrics</h3>
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Metric Type
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Platform
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Value
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Measured
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {metrics.slice(0, 10).map((metric) => (
                  <tr key={metric.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {describeMetric(metric.name).label}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        {metric.platform === 'facebook' ? '📘' : '📷'}
                        {metric.platform.charAt(0).toUpperCase() + metric.platform.slice(1)}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {metric.value.toLocaleString()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {new Date(metric.measuredAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {metrics.length > 10 && (
          <p className="mt-2 text-sm text-gray-500 text-center">
            Showing 10 of {metrics.length} metrics
          </p>
        )}
      </div>
    </div>
  );
}
