import type { Metric } from '@/types/api';

const LABELS: Record<string, { label: string; icon: string }> = {
  engagement: { label: 'Engagement', icon: '⚡' },
  post_engagements: { label: 'Engagement', icon: '⚡' },
  impressions: { label: 'Impressions', icon: '👁️' },
  reach: { label: 'Reach', icon: '📈' },
  likes: { label: 'Likes', icon: '❤️' },
  comments: { label: 'Comments', icon: '💬' },
  shares: { label: 'Shares', icon: '🔄' },
  views: { label: 'Views', icon: '▶️' },
};

/** Readable name for a Meta metric; unknown names are shown rather than hidden. */
export function describeMetric(name: string): { label: string; icon: string } {
  const words = name.replace(/_/g, ' ');
  return LABELS[name] ?? { label: words.charAt(0).toUpperCase() + words.slice(1), icon: '📊' };
}

/**
 * Total per metric. Each reading is a running total for its post, so only the
 * newest reading of each metric on each publication counts.
 */
export function totalsByMetric(metrics: Metric[]): Array<{ name: string; value: number }> {
  const newest = new Map<string, Metric>();
  for (const metric of metrics) {
    const key = `${metric.publication}:${metric.name}`;
    const current = newest.get(key);
    if (!current || metric.measuredAt > current.measuredAt) newest.set(key, metric);
  }

  const totals = new Map<string, number>();
  for (const { name, value } of newest.values()) {
    totals.set(name, (totals.get(name) ?? 0) + value);
  }
  return [...totals].map(([name, value]) => ({ name, value }));
}
