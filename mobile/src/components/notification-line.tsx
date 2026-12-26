import { router } from 'expo-router';
import { View } from 'react-native';
import type { Notification } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { Badge, Card, Icon, Txt, type IconName } from './ui';

const ICONS: Record<Notification['kind'], IconName> = {
  post_failed: 'alert-circle-outline',
  post_unclear: 'help-circle-outline',
  post_published: 'checkmark-circle-outline',
  account_ended: 'link-outline',
  account_ending: 'time-outline',
};

export function NotificationLine({ line, isNew }: { line: Notification; isNew: boolean }) {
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
