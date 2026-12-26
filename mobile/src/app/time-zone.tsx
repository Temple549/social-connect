import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Button, Field, Icon, Notice, Txt } from '@/components/ui';
import { allZones, formatInZone } from '@/lib/contracts/zoned-time';
import { space, useTheme } from '@/lib/theme';
import { useSaveWorkspace } from '@/lib/use-save-workspace';
import { useTimeZone } from '@/lib/use-time-zone';
import { ZONES } from '@/lib/zones';

const readable = (zone: string) => zone.replace(/_/g, ' ');

export default function TimeZoneScreen() {
  const t = useTheme();
  const { zone } = useTimeZone();
  const [selected, setSelected] = useState(zone);
  const [search, setSearch] = useState('');
  const save = useSaveWorkspace();
  const zones = useMemo(() => [...new Set([...ZONES, ...allZones(zone)])].sort(), [zone]);
  const wanted = search.trim().toLowerCase();
  const shown = wanted ? zones.filter((item) => readable(item).toLowerCase().includes(wanted)) : zones;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ padding: space.lg, gap: space.md }}>
        <Field
          label="Search for a city"
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
        />
        <Txt variant="caption" color={t.muted}>
          Scheduled posts still go out at the same real moment. Only the clock time shown for them
          changes.
        </Txt>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: item === selected }}
            aria-checked={item === selected}
            accessibilityLabel={readable(item)}
            onPress={() => setSelected(item)}
            style={[styles.row, { borderBottomColor: t.border }]}
          >
            <Txt style={{ flex: 1 }}>{readable(item)}</Txt>
            {item === selected ? <Icon name="checkmark" color={t.accent} /> : null}
          </Pressable>
        )}
        ListEmptyComponent={
          <Txt color={t.muted} style={{ padding: space.lg }}>
            No city found. Try the largest city near you.
          </Txt>
        }
      />
      <View style={{ padding: space.lg, gap: space.sm }}>
        {save.error ? <Notice tone="danger" text={save.error.message} /> : null}
        <Txt variant="caption" color={t.muted} style={{ textAlign: 'center' }}>
          {`It is now ${formatInZone(selected, new Date(), 'dayTime')} in ${readable(selected)}.`}
        </Txt>
        <Button
          title="Save"
          loading={save.isPending}
          onPress={() => save.mutate({ timeZone: selected }, { onSuccess: () => router.back() })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
