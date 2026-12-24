import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { Calendar } from '@/components/calendar';
import { PostCard } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Chips, EmptyState, IconButton } from '@/components/ui';
import { contentList } from '@/lib/queries';
import { space } from '@/lib/theme';
import type { ContentStatus } from '@/lib/types';

type Filter = 'all' | ContentStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'published', label: 'Published' },
];

const EMPTY_TITLE: Record<Filter, string> = {
  all: 'No posts yet',
  draft: 'No drafts',
  scheduled: 'Nothing scheduled',
  published: 'Nothing published yet',
};

export default function ContentScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const query = useQuery(contentList);
  const refreshControl = usePullToRefresh(query.refetch);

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
      <QueryView query={query}>
        {(items) =>
          view === 'calendar' ? (
            <ScreenScroll refreshControl={refreshControl}>
              <Calendar items={items} />
            </ScreenScroll>
          ) : (
            <>
              <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
                <Chips options={FILTERS} value={filter} onChange={setFilter} />
              </View>
              <FlatList
                data={filter === 'all' ? items : items.filter((item) => item.status === filter)}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => <PostCard content={item} />}
                refreshControl={refreshControl}
                contentContainerStyle={{
                  paddingHorizontal: space.lg,
                  paddingBottom: space.xxl,
                  gap: space.sm,
                }}
                ListEmptyComponent={
                  <EmptyState icon="grid-outline" title={EMPTY_TITLE[filter]}>
                    <Button title="Create post" icon="add" onPress={() => router.push('/compose')} />
                  </EmptyState>
                }
              />
            </>
          )
        }
      </QueryView>
    </TabScreen>
  );
}
