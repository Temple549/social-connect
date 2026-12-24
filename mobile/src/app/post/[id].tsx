import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { MetricGrid } from '@/components/metric-grid';
import { StatusBadge } from '@/components/post-card';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { Badge, Button, Card, Icon, SectionHeader, Txt, type Tone } from '@/components/ui';
import { describeWhen, formatWhen, platformName } from '@/lib/format';
import { contentDetail, invalidateContent, mediaFor, publicationsFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import type { Content, Publication } from '@/lib/types';
import { usePostInsights } from '@/lib/use-post-insights';

export default function Post() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useQueryClient();
  const query = useQuery(contentDetail(id));
  const refreshControl = usePullToRefresh(() => invalidateContent(client, id));
  return (
    <ScreenScroll refreshControl={refreshControl}>
      <QueryView query={query}>{(post) => <Details post={post} />}</QueryView>
    </ScreenScroll>
  );
}

function Details({ post }: { post: Content }) {
  const t = useTheme();
  const client = useQueryClient();
  const isDraft = post.status === 'draft';
  const media = useQuery(mediaFor(post.id));
  const publications = useQuery({ ...publicationsFor(post.id), enabled: !isDraft });
  const live = publications.data?.filter((item) => item.status === 'published') ?? [];
  const settled =
    publications.data !== undefined &&
    publications.data.length > 0 &&
    publications.data.every((item) => item.status === 'published' || item.status === 'failed');

  // Once every platform has answered, the post's own status may have changed too.
  useEffect(() => {
    if (settled && post.status === 'scheduled') {
      client.invalidateQueries({ queryKey: ['content'] });
    }
  }, [settled, post.status, client]);

  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.row}>
        <StatusBadge status={post.status} />
        <Txt variant="caption" color={t.muted}>
          {describeWhen(post)}
        </Txt>
      </View>

      {media.data?.map((item) =>
        item.type === 'image' ? (
          <Image
            key={item.id}
            source={item.url}
            style={[styles.photo, { backgroundColor: t.sunken }]}
            contentFit="contain"
            accessibilityLabel="Photo for this post"
          />
        ) : (
          <Card key={item.id} style={styles.row}>
            <Icon name="videocam-outline" color={t.muted} />
            <Txt style={{ flex: 1 }} numberOfLines={1}>
              {item.fileName}
            </Txt>
          </Card>
        )
      )}

      <Txt color={post.caption ? t.text : t.muted} selectable>
        {post.caption ?? 'No caption'}
      </Txt>

      {isDraft ? (
        <View style={{ gap: space.md }}>
          <Button
            title="Publish or schedule"
            icon="paper-plane-outline"
            onPress={() => router.push(`/publish/${post.id}`)}
          />
          <Button
            title="Edit"
            icon="create-outline"
            variant="secondary"
            onPress={() => router.push({ pathname: '/compose', params: { id: post.id } })}
          />
        </View>
      ) : null}

      {publications.data?.length ? (
        <View style={{ gap: space.sm }}>
          <SectionHeader title="Platforms" />
          {publications.data.map((item) => (
            <PublicationRow key={item._id} publication={item} />
          ))}
        </View>
      ) : null}

      {live.length > 0 ? (
        <>
          <Performance contentId={post.id} publications={live} />
          <Button
            title="View comments"
            icon="chatbubble-outline"
            variant="secondary"
            onPress={() => router.navigate({ pathname: '/inbox', params: { post: post.id } })}
          />
        </>
      ) : null}
    </View>
  );
}

function describePublication(item: Publication): { text: string; tone: Tone; detail?: string } {
  if (item.status === 'published') {
    return {
      text: 'Published',
      tone: 'success',
      detail: item.publishedAt ? formatWhen(item.publishedAt) : undefined,
    };
  }
  if (item.status === 'publishing') return { text: 'Publishing', tone: 'accent' };
  if (item.nextAttemptAt) {
    return {
      text: 'Trying again',
      tone: 'warning',
      detail: `Next try ${formatWhen(item.nextAttemptAt)}`,
    };
  }
  if (item.status === 'pending') return { text: 'Waiting', tone: 'accent' };
  return {
    text: 'Failed',
    tone: 'danger',
    detail:
      item.error?.code === 'PROVIDER_OUTCOME_UNKNOWN'
        ? `We couldn't confirm this. Check ${platformName[item.platform]} before posting again.`
        : (item.error?.message ?? 'This post could not be published.'),
  };
}

function PublicationRow({ publication }: { publication: Publication }) {
  const t = useTheme();
  const { text, tone, detail } = describePublication(publication);
  return (
    <Card style={styles.row}>
      <Icon name={publication.platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'} />
      <View style={{ flex: 1 }}>
        <Txt variant="label">{platformName[publication.platform]}</Txt>
        {detail ? (
          <Txt variant="caption" color={t.muted}>
            {detail}
          </Txt>
        ) : null}
      </View>
      <Badge text={text} tone={tone} />
    </Card>
  );
}

function Performance({
  contentId,
  publications,
}: {
  contentId: string;
  publications: Publication[];
}) {
  const query = usePostInsights(
    contentId,
    publications.map((item) => item.platform)
  );
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title="Performance" />
      <QueryView query={query}>
        {(items) => <MetricGrid metrics={items} empty="No numbers from the platforms yet." />}
      </QueryView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  photo: { width: '100%', aspectRatio: 1, borderRadius: radius.lg },
});
