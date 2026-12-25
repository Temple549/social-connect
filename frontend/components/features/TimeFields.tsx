import { useId } from 'react';
import { dayIn, type ChosenTime, type ClockFields } from '@/lib/time-zone';

interface TimeFieldsProps {
  zone: string;
  zoneName: string;
  value: ClockFields;
  onChange: (value: ClockFields) => void;
  /** What the fields mean, from chooseTime. */
  chosen: ChosenTime;
}

const FIELD =
  'w-full min-w-0 rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500';

/** A date and a time in the workspace's zone, which is always named beside them. */
export function TimeFields({ zone, zoneName, value, onChange, chosen }: TimeFieldsProps) {
  const id = useId();
  const problem = 'problem' in chosen ? chosen.problem : undefined;
  const message = problem ?? ('note' in chosen ? chosen.note : undefined);
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium text-gray-700">
          Date
          <input
            type="date"
            value={value.date}
            min={dayIn(zone, new Date())}
            onChange={(event) => onChange({ ...value, date: event.target.value })}
            aria-describedby={id}
            aria-invalid={!!problem}
            className={`mt-1 ${FIELD}`}
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Time
          <input
            type="time"
            value={value.time}
            onChange={(event) => onChange({ ...value, time: event.target.value })}
            aria-describedby={id}
            aria-invalid={!!problem}
            className={`mt-1 ${FIELD}`}
          />
        </label>
      </div>
      <div id={id} className="mt-2 text-sm">
        <p className="text-gray-600">{zoneName} time</p>
        <p role="status" className={problem ? 'text-red-700' : 'text-gray-700'}>
          {message}
        </p>
      </div>
    </div>
  );
}
