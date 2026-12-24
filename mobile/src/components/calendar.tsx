import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { radius, space, useTheme } from '@/lib/theme';
import type { Content } from '@/lib/contracts';
import { PostCard } from './post-card';
import { Card, IconButton, SectionHeader, Txt } from './ui';

export function Calendar({ items }: { items: Content[] }) {
  const t = useTheme();
  const [selected, setSelected] = useState(() => new Date());
  const [month, setMonth] = useState(() => startOfMonth(new Date()));

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) }),
    [month]
  );
  const byDay = useMemo(() => {
    const map = new Map<string, Content[]>();
    for (const item of items) {
      if (!item.scheduledAt) continue;
      const key = format(new Date(item.scheduledAt), 'yyyy-MM-dd');
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [items]);
  const postsOn = (day: Date) => byDay.get(format(day, 'yyyy-MM-dd')) ?? [];
  const selectedPosts = postsOn(selected);

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <View style={styles.header}>
          <IconButton
            name="chevron-back"
            label="Previous month"
            onPress={() => setMonth(addMonths(month, -1))}
          />
          <Txt variant="label" accessibilityLiveRegion="polite">
            {format(month, 'MMMM yyyy')}
          </Txt>
          <IconButton
            name="chevron-forward"
            label="Next month"
            onPress={() => setMonth(addMonths(month, 1))}
          />
        </View>
        <View style={styles.grid}>
          {days.slice(0, 7).map((day) => (
            <Txt key={day.toISOString()} variant="caption" color={t.muted} style={styles.weekday}>
              {format(day, 'EEEEE')}
            </Txt>
          ))}
          {days.map((day) => {
            const count = postsOn(day).length;
            const isSelected = isSameDay(day, selected);
            const color = isSelected
              ? t.onPrimary
              : isToday(day)
                ? t.accent
                : isSameMonth(day, month)
                  ? t.text
                  : t.muted;
            return (
              <Pressable
                key={day.toISOString()}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${format(day, 'EEEE d MMMM')}, ${count} ${count === 1 ? 'post' : 'posts'}`}
                onPress={() => setSelected(day)}
                style={styles.cell}
              >
                <View style={[styles.day, isSelected && { backgroundColor: t.primary }]}>
                  <Txt color={color} style={{ fontWeight: isToday(day) ? '700' : '400' }}>
                    {format(day, 'd')}
                  </Txt>
                  <View
                    style={[
                      styles.dot,
                      count > 0 && { backgroundColor: isSelected ? t.onPrimary : t.primary },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <SectionHeader title={format(selected, 'EEEE d MMMM')} />
      {selectedPosts.map((item) => (
        <PostCard key={item.id} content={item} />
      ))}
      {selectedPosts.length === 0 ? <Txt color={t.muted}>No posts on this day.</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', paddingVertical: space.xs },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  day: {
    width: 42,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
