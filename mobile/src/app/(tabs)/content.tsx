import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { Calendar } from '@/components/calendar';
import { PostCard } from '@/components/post-card';
import { QueryView, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Chips, EmptyState, IconButton } from '@/components/ui';
import type { ContentStatus } from '@/lib/contracts';
import { contentPages } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';

type Filter = 'all' | ContentStatus;

const FILTERS: { value: Filter; label: string; empty: string }[] = [
  { value: 'all', label: 'All', empty: 'No posts yet' },
  { value: 'draft', label: 'Drafts', empty: 'No drafts' },
  { value: 'scheduled', label: 'Scheduled', empty: 'Nothing scheduled' },
  { value: 'published', label: 'Published', empty: 'Nothing published yet' },
  { value: 'failed', label: 'Failed', empty: 'Nothing failed' },
  { value: 'needs_review', label: 'Needs review', empty: 'Nothing to review' },
];

export default function ContentScreen() {
  const [view, setView] = useState<'list' | 'calendar'>('list');
  return (
    <TabScreen
      title="Content"
      right={
        <IconButton
          name={view === 'list' ? 'calendar-outline' : 'list-outline'}
          label={view === 'list' ? 'Show calendar' : 'Show list'}
          onPress={() => setView(view === 'list' ? 'calendar' : 'list')}
        />
      }
    >
      {view === 'list' ? <PostList /> : <Calendar />}
    </TabScreen>
  );
}

function PostList() {
  const t = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const query = useInfiniteQuery(contentPages(filter === 'all' ? undefined : filter));
  const refreshControl = usePullToRefresh(query.refetch);

  return (
    <>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
        <Chips options={FILTERS} value={filter} onChange={setFilter} />
      </View>
      <QueryView query={query}>
        {({ pages }) => (
          <FlatList
            data={pages.flatMap((page) => page.data)}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <PostCard content={item} />}
            refreshControl={refreshControl}
            onEndReached={() => {
              if (query.hasNextPage && !query.isFetching) query.fetchNextPage();
            }}
            contentContainerStyle={{
              paddingHorizontal: space.lg,
              paddingBottom: space.xxl,
              gap: space.sm,
            }}
            ListFooterComponent={
              query.isFetchingNextPage ? <ActivityIndicator color={t.muted} /> : undefined
            }
            ListEmptyComponent={
              <EmptyState
                icon="grid-outline"
                title={FILTERS.find(({ value }) => value === filter)?.empty ?? 'No posts'}
              >
                <Button title="Create post" icon="add" onPress={() => router.push('/compose')} />
              </EmptyState>
            }
          />
        )}
      </QueryView>
    </>
  );
}
