import { View } from 'react-native';
import type { TimeFieldsProps } from './time-fields';
import { Notice, Txt } from './ui';

/** Development preview only: the native pickers have no web version. */
export function TimeFields({ zoneName, value, onChange, chosen }: TimeFieldsProps) {
  return (
    <View style={{ gap: 8 }}>
      <input
        type="datetime-local"
        aria-label="Date and time"
        value={`${value.date}T${value.time}`}
        onChange={(event) => {
          const [date, time] = event.target.value.split('T');
          if (date && time) onChange({ date, time: time.slice(0, 5) });
        }}
        style={{ padding: 12, fontSize: 16, borderRadius: 12 }}
      />
      <Txt variant="caption">{`${zoneName} time`}</Txt>
      {'problem' in chosen ? <Notice tone="danger" text={chosen.problem} /> : null}
      {'note' in chosen && chosen.note ? <Notice tone="neutral" text={chosen.note} /> : null}
    </View>
  );
}
