import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NotificationLine } from '@/components/notification-line';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { EmptyState, Notice, SectionHeader, Txt } from '@/components/ui';
import { markNotificationsSeen } from '@/lib/api';
import type { Notification } from '@/lib/contracts';
import { notifications } from '@/lib/queries';
import { space } from '@/lib/theme';

export default function NotificationsScreen() {
  const client = useQueryClient();
  const query = useQuery(notifications);
  const refreshControl = usePullToRefresh(query.refetch);
  /** What was new when this screen opened, or arrived since. It stays marked until leaving. */
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const { mutate: markSeen } = useMutation({
    mutationFn: ({ upTo }: { upTo: string; ids: string[] }) => markNotificationsSeen(upTo),
    onMutate: ({ ids }) => setMarked((before) => new Set([...before, ...ids])),
    // If this fails they are simply new again next time.
    onSuccess: (latest) => client.setQueryData(notifications.queryKey, latest),
  });

  const { data } = query;
  useEffect(() => {
    if (!data || data.newCount === 0) return;
    const fresh = [...data.needsYou, ...data.published].filter(({ isNew }) => isNew);
    const newest = fresh.map(({ at }) => at).sort().at(-1);
    if (newest) markSeen({ upTo: newest, ids: fresh.map(({ id }) => id) });
  }, [data, markSeen]);

  return (
    <ScreenScroll refreshControl={refreshControl}>
      {data && query.isError ? (
        <Notice
          tone="warning"
          text="This list may be out of date."
          action="Try again"
          onPress={() => query.refetch()}
        />
      ) : null}
      <QueryView query={query}>
        {({ needsYou, published, complete }) =>
          needsYou.length === 0 && published.length === 0 ? (
            <EmptyState
              icon="notifications-outline"
              title="Nothing new"
              text="Results of your posts appear here."
            />
          ) : (
            <>
              <Group title="Needs you" lines={needsYou} marked={marked} />
              <Group title="Published" lines={published} marked={marked} />
              {complete ? null : <Txt>Older ones are not shown here.</Txt>}
            </>
          )
        }
      </QueryView>
    </ScreenScroll>
  );
}

function Group({
  title,
  lines,
  marked,
}: {
  title: string;
  lines: Notification[];
  marked: ReadonlySet<string>;
}) {
  if (lines.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title={title} />
      {lines.map((line) => (
        <NotificationLine key={line.id} line={line} isNew={line.isNew || marked.has(line.id)} />
      ))}
    </View>
  );
}
