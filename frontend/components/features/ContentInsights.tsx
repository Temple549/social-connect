'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getContentInsights } from '@/lib/api/analytics';
import { MetricCard } from './MetricCard';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

interface ContentInsightsProps {
  contentId: string;
}

type Platform = 'facebook' | 'instagram';

interface AggregatedMetrics {
  [key: string]: number;
}

export function ContentInsights({ contentId }: ContentInsightsProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('facebook');
  const token = getToken();

  const { data: metrics, isLoading, error, refetch } = useQuery({
    queryKey: ['content-insights', contentId, selectedPlatform],
    queryFn: () => getContentInsights(contentId, selectedPlatform, token!),
    enabled: !!token,
  });

  if (isLoading) {
    return (
      <div className="border-t border-gray-200 pt-4">
        <h3 className="text-sm font-medium text-gray-700 mb-3">Performance Insights</h3>
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border-t border-gray-200 pt-4">
        <h3 className="text-sm font-medium text-gray-700 mb-3">Performance Insights</h3>
        <ErrorMessage
          message="Failed to load insights"
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  if (!metrics || metrics.length === 0) {
    return (
      <div className="border-t border-gray-200 pt-4">
        <h3 className="text-sm font-medium text-gray-700 mb-3">Performance Insights</h3>
        <EmptyState
          title="No insights yet"
          description={`No ${selectedPlatform} insights available for this content.`}
        />
      </div>
    );
  }

  // Aggregate metrics by type
  const aggregated = metrics.reduce<AggregatedMetrics>((acc, metric) => {
    const key = metric.metricType.toLowerCase();
    acc[key] = (acc[key] || 0) + metric.value;
    return acc;
  }, {});

  const platformConfig = {
    facebook: {
      name: 'Facebook',
      icon: '📘',
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
      borderColor: 'border-blue-500',
    },
    instagram: {
      name: 'Instagram',
      icon: '📷',
      color: 'text-pink-600',
      bgColor: 'bg-pink-50',
      borderColor: 'border-pink-500',
    },
  };

  const metricLabels: Record<string, { label: string; icon: string }> = {
    likes: { label: 'Likes', icon: '❤️' },
    comments: { label: 'Comments', icon: '💬' },
    shares: { label: 'Shares', icon: '🔄' },
    impressions: { label: 'Impressions', icon: '👁️' },
    reach: { label: 'Reach', icon: '📈' },
    engagement: { label: 'Engagement', icon: '⚡' },
    reactions: { label: 'Reactions', icon: '😊' },
    views: { label: 'Views', icon: '▶️' },
  };

  return (
    <div className="border-t border-gray-200 pt-4">
      <h3 className="text-sm font-medium text-gray-700 mb-3">Performance Insights</h3>

      {/* Platform Tabs */}
      <div className="flex gap-2 mb-4">
        {(['facebook', 'instagram'] as Platform[]).map((platform) => {
          const config = platformConfig[platform];
          const isActive = selectedPlatform === platform;

          return (
            <button
              key={platform}
              onClick={() => setSelectedPlatform(platform)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border font-medium text-sm transition-colors ${
                isActive
                  ? `${config.borderColor} ${config.bgColor} ${config.color}`
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
              }`}
            >
              <span>{config.icon}</span>
              {config.name}
            </button>
          );
        })}
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {Object.entries(aggregated).map(([key, value]) => {
          const metricInfo = metricLabels[key];
          if (!metricInfo) return null;

          return (
            <div
              key={key}
              className="bg-gray-50 rounded-lg p-3 border border-gray-200"
            >
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-medium text-gray-600">{metricInfo.label}</p>
                <span className="text-lg">{metricInfo.icon}</span>
              </div>
              <p className="text-xl font-semibold text-gray-900">
                {value.toLocaleString()}
              </p>
            </div>
          );
        })}
      </div>

      {Object.keys(aggregated).length === 0 && (
        <EmptyState
          title="No metrics"
          description={`No ${selectedPlatform} metrics available yet.`}
        />
      )}
    </div>
  );
}
