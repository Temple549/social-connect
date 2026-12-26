import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { InstagramCopy } from '@/components/instagram-copy';
import { MetricGrid } from '@/components/metric-grid';
import { PlatformChips } from '@/components/platform-chips';
import { StatusBadge } from '@/components/post-card';
import { PostReadiness } from '@/components/post-readiness';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { VideoPlayer } from '@/components/video-player';
import { Badge, Button, Card, Icon, Notice, SectionHeader, Txt, type Tone } from '@/components/ui';
import { deleteContent, resolvePublication, unscheduleContent } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import type { Content, Platform, Publication } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { actionsFor } from '@/lib/publishing';
import {
  contentDetail,
  insightsFor,
  invalidateContent,
  mediaFor,
  publicationsFor,
} from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { usePublishedPlatforms } from '@/lib/use-published-platforms';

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
  const { describe } = useTimeZone();
  const client = useQueryClient();
  const media = useQuery(mediaFor(post.id));
  const { platforms, selected, select } = usePublishedPlatforms(post.id);

  // The post and its platforms are saved together, so a new status means new outcomes.
  useEffect(() => {
    client.invalidateQueries({ queryKey: publicationsFor(post.id).queryKey });
    client.invalidateQueries({ queryKey: ['content', 'with'] });
    client.invalidateQueries({ queryKey: ['content', 'pages'] });
  }, [post.status, post.id, client]);

  return (
    <View style={{ gap: space.lg }}>
      <View style={styles.row}>
        <StatusBadge status={post.status} />
        <Txt variant="caption" color={t.muted}>
          {describe(post)}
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
          <VideoPlayer
            key={item.id}
            uri={item.url}
            label="Video for this post"
            style={{ aspectRatio: 1 }}
          />
        )
      )}

      <Txt color={post.caption ? t.text : t.muted} selectable>
        {post.caption ?? 'No caption'}
      </Txt>

      {post.status === 'draft' ? null : <Outcomes contentId={post.id} />}
      {actionsFor(post.status).canEdit && media.data ? (
        <PostReadiness contentId={post.id} post={{ caption: post.caption, media: media.data }}>
          <InstagramCopy post={post} media={media.data} />
        </PostReadiness>
      ) : null}
      <Actions post={post} />

      {selected ? (
        <>
          <Performance
            contentId={post.id}
            platforms={platforms}
            selected={selected}
            onSelect={select}
          />
          <Button
            title="View comments"
            icon="chatbubble-outline"
            variant="secondary"
            onPress={() => router.navigate({ pathname: '/inbox', params: { post: post.id, platform: selected } })}
          />
        </>
      ) : null}
    </View>
  );
}

function Actions({ post }: { post: Content }) {
  const client = useQueryClient();
  const { canEdit, canSchedule, canCancel, canDelete } = actionsFor(post.status);
  const cancel = useMutation({
    mutationFn: () => unscheduleContent(post.id),
    // Also after a refusal: it usually means the post has just started publishing.
    onSettled: () => invalidateContent(client, post.id),
  });
  const remove = useMutation({
    mutationFn: () => deleteContent(post.id),
    onSuccess: () => {
      router.back();
      client.removeQueries({ queryKey: contentDetail(post.id).queryKey });
      return invalidateContent(client, post.id);
    },
  });
  const error = cancel.error ?? remove.error;
  if (!canSchedule && !canCancel && !canDelete && !error) return null;

  return (
    <View style={{ gap: space.md }}>
      {error ? <Notice tone="danger" text={error.message} /> : null}
      {post.status === 'scheduled' && post.scheduledAt ? (
        <Button
          title="Change time"
          icon="time-outline"
          onPress={() =>
            router.push({
              pathname: '/move/[id]',
              params: { id: post.id, from: post.scheduledAt ?? '' },
            })
          }
        />
      ) : null}
      {canSchedule ? (
        <Button
          title={
            { draft: 'Publish or schedule', failed: 'Try again' }[post.status as string] ??
            'Change accounts'
          }
          icon="paper-plane-outline"
          variant={post.status === 'scheduled' ? 'secondary' : 'primary'}
          onPress={() => router.push(`/publish/${post.id}`)}
        />
      ) : null}
      {canEdit ? (
        <Button
          title="Edit"
          icon="create-outline"
          variant="secondary"
          onPress={() => router.push({ pathname: '/compose', params: { id: post.id } })}
        />
      ) : null}
      {canCancel ? (
        <Button
          title={post.status === 'scheduled' ? 'Cancel schedule' : 'Cancel publishing'}
          icon="close-circle-outline"
          variant="secondary"
          loading={cancel.isPending}
          onPress={() => cancel.mutate()}
        />
      ) : null}
      {canDelete ? (
        <Button
          title="Delete post"
          variant="danger"
          loading={remove.isPending}
          onPress={() =>
            confirm(
              'Delete this post?',
              "The post and its photo or video will be deleted. This can't be undone.",
              'Delete',
              () => remove.mutate()
            )
          }
        />
      ) : null}
    </View>
  );
}

const OUTCOME: Record<Publication['status'], { text: string; tone: Tone }> = {
  pending: { text: 'Scheduled', tone: 'accent' },
  queued: { text: 'Queued', tone: 'accent' },
  publishing: { text: 'Publishing', tone: 'accent' },
  published: { text: 'Published', tone: 'success' },
  failed: { text: 'Failed', tone: 'danger' },
  needs_review: { text: 'Needs review', tone: 'warning' },
};

function Outcomes({ contentId }: { contentId: string }) {
  const client = useQueryClient();
  const query = useQuery(publicationsFor(contentId));
  const resolve = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'published' | 'not_published' }) =>
      resolvePublication(id, outcome),
    onSettled: () => invalidateContent(client, contentId),
  });
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title="Platforms" />
      {resolve.error ? <Notice tone="danger" text={resolve.error.message} /> : null}
      <QueryView query={query}>
        {(items) =>
          items.map((item) => (
            <Outcome
              key={item.id}
              publication={item}
              isResolving={resolve.isPending}
              onResolve={(outcome) => resolve.mutate({ id: item.id, outcome })}
            />
          ))
        }
      </QueryView>
    </View>
  );
}

function Outcome({
  publication,
  isResolving,
  onResolve,
}: {
  publication: Publication;
  isResolving: boolean;
  onResolve: (outcome: 'published' | 'not_published') => void;
}) {
  const t = useTheme();
  const { when } = useTimeZone();
  const { platform, status, publishedAt, nextAttemptAt, error, platformUrl, asReel } = publication;
  const { text, tone } = OUTCOME[status] ?? { text: status, tone: 'neutral' };
  const details = [
    status === 'published' && publishedAt ? when(publishedAt) : null,
    error?.message,
    nextAttemptAt
      ? `${status === 'publishing' ? 'Next check' : 'Next try'} ${when(nextAttemptAt)}`
      : null,
  ].filter(Boolean);

  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.row}>
        <Icon name={platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'} />
        <View style={{ flex: 1 }}>
          <Txt variant="label">{`${platformName[platform]}${asReel ? ' Reel' : ''}`}</Txt>
          {details.map((detail) => (
            <Txt key={detail} variant="caption" color={t.muted}>
              {detail}
            </Txt>
          ))}
        </View>
        <Badge text={text} tone={tone} />
      </View>
      {status === 'needs_review' ? (
        <View style={{ gap: space.sm }}>
          <Txt variant="caption" color={t.muted}>
            {`Look on ${platformName[platform]}, then tell us what you see.`}
          </Txt>
          <Button
            title="It was published"
            variant="secondary"
            disabled={isResolving}
            onPress={() => onResolve('published')}
          />
          <Button
            title="It was not published"
            variant="secondary"
            disabled={isResolving}
            onPress={() => onResolve('not_published')}
          />
        </View>
      ) : null}
      {status === 'published' && platformUrl ? (
        <Button
          title={`View on ${platformName[platform]}`}
          icon="open-outline"
          variant="secondary"
          onPress={() => WebBrowser.openBrowserAsync(platformUrl)}
        />
      ) : null}
    </Card>
  );
}

function Performance({
  contentId,
  platforms,
  selected,
  onSelect,
}: {
  contentId: string;
  platforms: Platform[];
  selected: Platform;
  onSelect: (platform: Platform) => void;
}) {
  const query = useQuery(insightsFor(contentId, selected));
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title="Performance" />
      <PlatformChips platforms={platforms} value={selected} onChange={onSelect} />
      <QueryView query={query}>
        {(readings) => <MetricGrid platform={selected} readings={readings} />}
      </QueryView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  photo: { width: '100%', aspectRatio: 1, borderRadius: radius.lg },
});
