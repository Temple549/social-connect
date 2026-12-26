import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { formatDay, type ChosenTime, type ClockFields } from '@/lib/contracts/zoned-time';
import { radius, space, useTheme } from '@/lib/theme';
import { Button, Notice, Txt } from './ui';

export interface TimeFieldsProps {
  zoneName: string;
  value: ClockFields;
  onChange: (value: ClockFields) => void;
  /** What the fields mean, from chooseTime. */
  chosen: ChosenTime;
}

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * The system pickers only know this phone's zone. They are given, and asked for, plain clock
 * numbers: 9:00 in the picker is 9:00 in the workspace's zone, wherever the phone is.
 */
function toPicker({ date, time }: ClockFields): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}
const dateFrom = (picked: Date) =>
  `${picked.getFullYear()}-${pad(picked.getMonth() + 1)}-${pad(picked.getDate())}`;
const timeFrom = (picked: Date) => `${pad(picked.getHours())}:${pad(picked.getMinutes())}`;

const timeLabel = (time: string) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(
    new Date(`2000-01-01T${time}:00Z`)
  );

/** A date and a time in the workspace's zone, which is always named beside them. */
export function TimeFields({ zoneName, value, onChange, chosen }: TimeFieldsProps) {
  const t = useTheme();
  const [open, setOpen] = useState<'date' | 'time' | null>(null);

  const accept = (mode: 'date' | 'time', picked: Date) =>
    onChange(
      mode === 'date' ? { ...value, date: dateFrom(picked) } : { ...value, time: timeFrom(picked) }
    );
  const show = (mode: 'date' | 'time') => {
    if (Platform.OS !== 'android') return setOpen(mode);
    DateTimePickerAndroid.open({
      mode,
      value: toPicker(value),
      onValueChange: (_event, picked) => accept(mode, picked),
    });
  };

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button
          title={formatDay(value.date, { weekday: 'short', month: 'short', day: 'numeric' })}
          icon="calendar-outline"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => show('date')}
        />
        <Button
          title={timeLabel(value.time)}
          icon="time-outline"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => show('time')}
        />
      </View>
      <TimeMessage zoneName={zoneName} chosen={chosen} />

      <Modal
        visible={open !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={styles.backdrop}
          onPress={() => setOpen(null)}
        />
        <View style={[styles.sheet, { backgroundColor: t.surface }]}>
          {open ? (
            <DateTimePicker
              mode={open}
              display={open === 'date' ? 'inline' : 'spinner'}
              value={toPicker(value)}
              themeVariant={t.dark ? 'dark' : 'light'}
              onValueChange={(_event, picked) => accept(open, picked)}
            />
          ) : null}
          <Button title="Done" onPress={() => setOpen(null)} />
        </View>
      </Modal>
    </View>
  );
}

function TimeMessage({ zoneName, chosen }: Pick<TimeFieldsProps, 'zoneName' | 'chosen'>) {
  const t = useTheme();
  return (
    <>
      <Txt variant="caption" color={t.muted}>{`${zoneName} time`}</Txt>
      {'problem' in chosen ? <Notice tone="danger" text={chosen.problem} /> : null}
      {'note' in chosen && chosen.note ? <Notice tone="neutral" text={chosen.note} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  sheet: {
    padding: space.lg,
    paddingBottom: space.xxl,
    gap: space.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
});
