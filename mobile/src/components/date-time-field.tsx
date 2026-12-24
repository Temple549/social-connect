import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { format } from 'date-fns';
import { Platform, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { Button, Txt } from './ui';

export interface DateTimeFieldProps {
  value: Date;
  onChange: (value: Date) => void;
}

export function DateTimeField({ value, onChange }: DateTimeFieldProps) {
  const t = useTheme();

  if (Platform.OS === 'ios') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt>Date and time</Txt>
        <DateTimePicker
          mode="datetime"
          display="compact"
          value={value}
          minimumDate={new Date()}
          themeVariant={t.dark ? 'dark' : 'light'}
          onValueChange={(_event, date) => onChange(date)}
        />
      </View>
    );
  }

  // Android has separate system dialogs for the date and the time.
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Button
        title={format(value, 'd MMM yyyy')}
        icon="calendar-outline"
        variant="secondary"
        style={{ flex: 1 }}
        onPress={() =>
          DateTimePickerAndroid.open({
            mode: 'date',
            value,
            minimumDate: new Date(),
            onValueChange: (_event, date) => {
              const next = new Date(value);
              next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
              onChange(next);
            },
          })
        }
      />
      <Button
        title={format(value, 'p')}
        icon="time-outline"
        variant="secondary"
        style={{ flex: 1 }}
        onPress={() =>
          DateTimePickerAndroid.open({
            mode: 'time',
            value,
            onValueChange: (_event, date) => {
              const next = new Date(value);
              next.setHours(date.getHours(), date.getMinutes(), 0, 0);
              onChange(next);
            },
          })
        }
      />
    </View>
  );
}
