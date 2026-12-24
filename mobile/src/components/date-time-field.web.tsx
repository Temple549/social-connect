import { format } from 'date-fns';
import type { DateTimeFieldProps } from './date-time-field';

/** Development preview only: the native picker has no web version. */
export function DateTimeField({ value, onChange }: DateTimeFieldProps) {
  return (
    <input
      type="datetime-local"
      aria-label="Date and time"
      value={format(value, "yyyy-MM-dd'T'HH:mm")}
      onChange={(event) => {
        const next = new Date(event.target.value);
        if (!Number.isNaN(next.getTime())) onChange(next);
      }}
      style={{ padding: 12, fontSize: 16, borderRadius: 12 }}
    />
  );
}
