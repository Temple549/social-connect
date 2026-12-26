import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { entriesByDay, type CalendarEntry } from '@/lib/contracts/calendar-entries';
import { dayIn, formatDay, monthDays, shiftMonth } from '@/lib/contracts/zoned-time';
import { platformName } from '@/lib/format';
import { calendarOf } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { PostThumbnail, StatusBadge } from './post-card';
import { ScreenScroll, usePullToRefresh } from './screen';
import { TimeZoneNote } from './time-zone-note';
import { Button, Card, Icon, IconButton, Notice, SectionHeader, Txt } from './ui';

/** A month of posts, by the days of the workspace's zone. */
export function Calendar() {
  const t = useTheme();
  const { zone, format, isKnown } = useTimeZone();
  const today = dayIn(zone, new Date());
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const month = chosenMonth ?? today.slice(0, 7);
  const day = chosenDay ?? today;
  const days = useMemo(() => monthDays(month), [month]);

  const query = useQuery({ ...calendarOf(zone, days), enabled: isKnown });
  const refreshControl = usePullToRefresh(query.refetch);
  const entries = useMemo(() => entriesByDay(query.data?.posts ?? [], zone), [query.data, zone]);
  const own = entries.get(day) ?? [];
  const isDayShown = days.includes(day);

  const showMonth = (next: string) => {
    setChosenMonth(next);
    setChosenDay(today.startsWith(next) ? today : `${next}-01`);
  };

  return (
    <ScreenScroll refreshControl={refreshControl}>
      <TimeZoneNote />
      {query.error ? (
        <Notice
          tone="warning"
          text={query.error.message}
          action="Try again"
          onPress={() => query.refetch()}
        />
      ) : null}
      {query.data && !query.data.complete ? (
        <Notice
          tone="warning"
          text="There are more posts than the calendar can show. The later ones are missing here; find them in the list."
        />
      ) : null}

      <Card>
        <View style={styles.header}>
          <IconButton
            name="chevron-back"
            label="Previous month"
            onPress={() => showMonth(shiftMonth(month, -1))}
          />
          <Txt variant="label" accessibilityLiveRegion="polite">
            {formatDay(`${month}-01`, { month: 'long', year: 'numeric' })}
          </Txt>
          <IconButton
            name="chevron-forward"
            label="Next month"
            onPress={() => showMonth(shiftMonth(month, 1))}
          />
        </View>
        <View style={styles.grid}>
          {days.slice(0, 7).map((item) => (
            <Txt key={item} variant="caption" color={t.muted} style={styles.weekday}>
              {formatDay(item, { weekday: 'narrow' })}
            </Txt>
          ))}
          {days.map((item) => {
            const count = entries.get(item)?.length ?? 0;
            const isSelected = item === day;
            const color = isSelected
              ? t.onPrimary
              : item === today
                ? t.accent
                : item.startsWith(month)
                  ? t.text
                  : t.muted;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${formatDay(item, { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} ${count === 1 ? 'post' : 'posts'}`}
                onPress={() => setChosenDay(item)}
                style={styles.cell}
              >
                <View style={[styles.day, isSelected && { backgroundColor: t.primary }]}>
                  <Txt color={color} maxFontSizeMultiplier={1.3} style={{ fontWeight: item === today ? '700' : '400' }}>
                    {Number(item.slice(-2))}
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

      {isDayShown ? (
        <>
          <SectionHeader
            title={formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' })}
          />
          {own.map((entry) => (
            <Entry key={entry.post.id} entry={entry} time={format(entry.at, 'time')} />
          ))}
          {own.length === 0 && query.data ? (
            <Txt color={t.muted}>No posts on this day.</Txt>
          ) : null}
          {query.isPending && !query.error ? <Txt color={t.muted}>Loading posts...</Txt> : null}
        </>
      ) : null}
    </ScreenScroll>
  );
}

function Entry({ entry, time }: { entry: CalendarEntry; time: string }) {
  const t = useTheme();
  const { post, publications, status, waitsUntil } = entry;
  const caption = post.caption || 'No caption';
  const platforms = publications.map(({ platform }) => platformName[platform]).join(' and ');
  const lost = publications.filter((item) => item.status === 'pending' && item.accountName === null);
  return (
    <Card style={{ gap: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${time}, ${caption}, ${platforms}`}
        onPress={() => router.push(`/post/${post.id}`)}
        style={styles.row}
      >
        <PostThumbnail contentId={post.id} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label" numberOfLines={1}>
            {caption}
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Txt variant="caption" color={t.muted}>
              {time}
            </Txt>
            {publications.map(({ id, platform }) => (
              <Icon
                key={id}
                name={platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'}
                size={14}
                color={t.muted}
              />
            ))}
          </View>
        </View>
        <StatusBadge status={status} />
      </Pressable>
      {lost.length > 0 ? (
        <Notice
          tone="warning"
          text={`The ${lost.map(({ platform }) => platformName[platform]).join(' and ')} account of this post is no longer connected. Cancel the schedule, then schedule it again.`}
        />
      ) : null}
      {waitsUntil ? (
        <Button
          title="Change time"
          icon="time-outline"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/move/[id]', params: { id: post.id, from: waitsUntil } })
          }
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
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
