import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Content, ContentStatus } from '@/lib/contracts';
import { captionPreview, thumbnailUrl } from '@/lib/format';
import { mediaFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { Badge, Card, Icon, Txt, type Tone } from './ui';

const STATUS: Record<ContentStatus, { text: string; tone: Tone }> = {
  draft: { text: 'Draft', tone: 'neutral' },
  scheduled: { text: 'Scheduled', tone: 'accent' },
  queued: { text: 'Queued', tone: 'accent' },
  publishing: { text: 'Publishing', tone: 'accent' },
  published: { text: 'Published', tone: 'success' },
  failed: { text: 'Failed', tone: 'danger' },
  needs_review: { text: 'Needs review', tone: 'warning' },
};

/** A newer server may send a status this version does not know. */
const statusOf = (status: ContentStatus) => STATUS[status] ?? { text: status, tone: 'neutral' };

export function StatusBadge({ status }: { status: ContentStatus }) {
  return <Badge {...statusOf(status)} />;
}

export function PostThumbnail({ contentId }: { contentId: string }) {
  const t = useTheme();
  const { data } = useQuery(mediaFor(contentId));
  const first = data?.[0];

  return (
    <View style={[styles.thumbnail, { backgroundColor: t.sunken }]}>
      {first?.type === 'image' ? (
        <Image
          source={thumbnailUrl(first.url)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          recyclingKey={first.id}
          accessible={false}
        />
      ) : (
        <Icon
          name={first ? 'videocam-outline' : 'document-text-outline'}
          size={22}
          color={t.muted}
        />
      )}
    </View>
  );
}

export function PostCard({ content }: { content: Content }) {
  const t = useTheme();
  const caption = captionPreview(content);
  const when = useTimeZone().describe(content);
  // With large text there is less room beside the state, so lines may wrap.
  const isLarge = useWindowDimensions().fontScale > 1.2;
  return (
    <Card
      label={`${caption}. ${statusOf(content.status).text}. ${when}`}
      onPress={() => router.push(`/post/${content.id}`)}
      style={styles.row}
    >
      <PostThumbnail contentId={content.id} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="label" numberOfLines={isLarge ? 2 : 1}>
          {caption}
        </Txt>
        <Txt variant="caption" color={t.muted}>
          {when}
        </Txt>
      </View>
      <StatusBadge status={content.status} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumbnail: {
    width: 52,
    height: 52,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
