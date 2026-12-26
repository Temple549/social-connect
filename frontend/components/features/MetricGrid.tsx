import { metricsOf, MISSING_DATA_REASON } from '@/lib/analytics/metrics';
import type { Platform } from '@/types/api';

interface MetricGridProps {
  platform: Platform;
  readings: Parameters<typeof metricsOf>[1];
}

/** All metrics of a platform. A missing number says so; it is never shown as zero. */
export function MetricGrid({ platform, readings }: MetricGridProps) {
  const metrics = metricsOf(platform, readings);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {metrics.map(({ name, label, icon, value }) => (
          <div key={name} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
            <dt className="flex items-center justify-between text-xs font-medium text-gray-600">
              {label}
              <span aria-hidden="true" className="text-lg">{icon}</span>
            </dt>
            <dd className={value === null ? 'mt-1 text-sm text-gray-500' : 'mt-1 text-xl font-semibold text-gray-900'}>
              {value === null ? 'Not available' : value.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>
      {metrics.some(({ value }) => value === null) && (
        <p className="mt-3 text-xs text-gray-500">{MISSING_DATA_REASON[platform]}</p>
      )}
    </>
  );
}
