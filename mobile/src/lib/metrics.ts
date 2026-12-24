import type { Metric } from './types';

const LABELS: Record<string, string> = {
  post_engagements: 'Engagement',
  post_reactions_by_type_total: 'Reactions',
};

export function metricLabel(name: string): string {
  if (LABELS[name]) return LABELS[name];
  const words = name.replace(/^post_/, '').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Each sync stores another snapshot of the same running total, so adding every
 * snapshot would count people twice. Keep the newest one per post and metric.
 */
export function latestSnapshots(metrics: Metric[]): Metric[] {
  const latest = new Map<string, Metric>();
  for (const metric of metrics) {
    const key = `${metric.publication}:${metric.name}`;
    const seen = latest.get(key);
    if (!seen || Date.parse(metric.measuredAt) > Date.parse(seen.measuredAt)) {
      latest.set(key, metric);
    }
  }
  return [...latest.values()];
}

/** Totals by display label, so Facebook reach and Instagram reach share one figure. */
export function totalsByLabel(metrics: Metric[]): { label: string; value: number }[] {
  const totals = new Map<string, number>();
  for (const metric of latestSnapshots(metrics)) {
    const label = metricLabel(metric.name);
    totals.set(label, (totals.get(label) ?? 0) + metric.value);
  }
  return [...totals].map(([label, value]) => ({ label, value }));
}
