interface MetricCardProps {
  title: string;
  value: number | string;
  icon?: string;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  platform?: 'facebook' | 'instagram';
}

export function MetricCard({ title, value, icon, trend, platform }: MetricCardProps) {
  const platformColors = {
    facebook: 'border-blue-500 bg-blue-50',
    instagram: 'border-pink-500 bg-pink-50',
  };

  const borderColor = platform ? platformColors[platform] : 'border-gray-200 bg-white';

  return (
    <div className={`rounded-lg border-2 p-6 ${borderColor}`}>
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-3xl font-semibold text-gray-900">
              {typeof value === 'number' ? value.toLocaleString() : value}
            </p>
            {trend && (
              <span
                className={`text-sm font-medium ${
                  trend.isPositive ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {trend.isPositive ? '↑' : '↓'} {Math.abs(trend.value)}%
              </span>
            )}
          </div>
        </div>
        {icon && <span className="text-3xl">{icon}</span>}
      </div>
    </div>
  );
}
