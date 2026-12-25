import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { Badge, Card, EmptyState, Icon, Notice, SectionHeader, Txt, type IconName } from '@/components/ui';
import { markNotificationsSeen } from '@/lib/api';
import type { Notification } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { notifications } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';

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
        <Line key={line.id} line={line} isNew={line.isNew || marked.has(line.id)} />
      ))}
    </View>
  );
}

const ICONS: Record<Notification['kind'], IconName> = {
  post_failed: 'alert-circle-outline',
  post_unclear: 'help-circle-outline',
  post_published: 'checkmark-circle-outline',
  account_ended: 'link-outline',
  account_ending: 'time-outline',
};

function Line({ line, isNew }: { line: Notification; isNew: boolean }) {
  const t = useTheme();
  const { when, format } = useTimeZone();
  const { heading, details } = describe(line, (value) => format(value, 'date'));
  const caption = line.contentId ? line.caption || 'No caption' : null;
  const isProblem = line.kind !== 'post_published';
  return (
    <Card
      label={[isNew ? 'New' : null, heading, caption, details, when(line.at)]
        .filter(Boolean)
        .join('. ')}
      onPress={() => router.push(line.contentId ? `/post/${line.contentId}` : '/profile')}
      style={{ flexDirection: 'row', gap: space.md }}
    >
      <Icon
        name={ICONS[line.kind] ?? 'notifications-outline'}
        color={isProblem ? t.danger : t.success}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="label">{heading}</Txt>
        {caption ? (
          <Txt color={t.muted} numberOfLines={1}>
            {caption}
          </Txt>
        ) : null}
        {details ? <Txt variant="caption">{details}</Txt> : null}
        <Txt variant="caption" color={t.muted}>
          {when(line.at)}
        </Txt>
      </View>
      {isNew ? (
        <View>
          <Badge text="New" tone="accent" />
        </View>
      ) : null}
    </Card>
  );
}

/** Same wording as the web app. */
function describe(
  line: Notification,
  formatDate: (value: string) => string
): { heading: string; details?: string } {
  const where = line.platforms.map((platform) => platformName[platform]).join(' and ');
  const waiting = line.waitingPosts
    ? ` ${line.waitingPosts} ${line.waitingPosts === 1 ? 'post is' : 'posts are'} waiting for it.`
    : '';
  switch (line.kind) {
    case 'post_failed':
      return { heading: `Not published to ${where}`, details: line.reason ?? undefined };
    case 'post_unclear':
      return {
        heading: `Did this post appear on ${where}?`,
        details: 'Look at the account, then tell us what you see.',
      };
    case 'post_published':
      return { heading: `Published to ${where}` };
    case 'account_ended':
      return {
        heading: `Reconnect ${line.accountName}`,
        details: `The connection to ${where} ended.${waiting}`,
      };
    case 'account_ending':
      return {
        heading: `Access to ${line.accountName} ends${line.endsAt ? ` on ${formatDate(line.endsAt)}` : ' soon'}`,
        details: `Reconnect the ${where} account before then.${waiting}`,
      };
    // A newer server may send a kind this version does not know.
    default:
      return { heading: `News about ${where}` };
  }
}
