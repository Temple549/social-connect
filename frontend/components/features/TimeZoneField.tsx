import { allZones, formatInZone } from '@/lib/time-zone';

interface TimeZoneFieldProps {
  value: string;
  onChange: (zone: string) => void;
}

/** The list of zones, with what choosing one means. */
export function TimeZoneField({ value, onChange }: TimeZoneFieldProps) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-gray-700">
        Time zone
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {allZones(value).map((option) => (
            <option key={option} value={option}>
              {option.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-gray-600">It is now {formatInZone(value, new Date(), 'dayTime')} there.</p>
      <p className="text-sm text-gray-600">
        Scheduled posts still go out at the same real moment. Only the clock time shown for them changes.
      </p>
    </div>
  );
}
