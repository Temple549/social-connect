import { onlineManager, type UseQueryResult } from '@tanstack/react-query';
import { useState, useSyncExternalStore, type PropsWithChildren, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { space, useTheme } from '@/lib/theme';
import { NotificationBell } from './notification-bell';
import { Button, EmptyState, Notice, Txt } from './ui';

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true
  );
}

/** Spinner state for pull to refresh, separate from background refetches. */
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const t = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <RefreshControl
      refreshing={refreshing}
      tintColor={t.muted}
      colors={[t.primary]}
      onRefresh={() => {
        setRefreshing(true);
        refresh()
          .catch(() => {})
          .finally(() => setRefreshing(false));
      }}
    />
  );
}

/** Frame shared by the tab screens: title row, offline banner, then content. */
export function TabScreen({
  title,
  eyebrow,
  right,
  children,
}: PropsWithChildren<{ title: string; eyebrow?: string; right?: ReactNode }>) {
  const t = useTheme();
  const online = useIsOnline();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          {eyebrow ? (
            <Txt variant="caption" color={t.muted} numberOfLines={1}>
              {eyebrow}
            </Txt>
          ) : null}
          <Txt variant="title" numberOfLines={1}>
            {title}
          </Txt>
        </View>
        {right}
        <NotificationBell />
      </View>
      {online ? null : (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          <Notice tone="warning" text="You're offline. Showing what was loaded last." />
        </View>
      )}
      {children}
    </SafeAreaView>
  );
}

export function ScreenScroll({
  children,
  refreshControl,
}: PropsWithChildren<{ refreshControl?: React.ComponentProps<typeof ScrollView>['refreshControl'] }>) {
  const t = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={styles.scroll}
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/** Loading, offline and error states for a query; renders children once data has arrived. */
export function QueryView<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  const t = useTheme();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <EmptyState icon="cloud-offline-outline" title="Couldn't load this" text={query.error.message}>
        <Button title="Try again" variant="secondary" onPress={() => query.refetch()} />
      </EmptyState>
    );
  }
  if (query.fetchStatus === 'paused') {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title="You're offline"
        text="This will load when you're back online."
      />
    );
  }
  return (
    <View style={{ paddingVertical: 48 }}>
      <ActivityIndicator color={t.muted} accessibilityLabel="Loading" />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  scroll: {
    padding: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    gap: space.md,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
