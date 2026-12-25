import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform as Device,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlatformChips } from '@/components/platform-chips';
import { PostThumbnail } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Card, EmptyState, Field, Icon, IconButton, Txt } from '@/components/ui';
import { replyToComment } from '@/lib/api';
import {
  MAX_REPLY_LENGTH,
  type Comment,
  type CommentReply,
  type Content,
  type Platform,
} from '@/lib/contracts';
import { captionPreview, platformName } from '@/lib/format';
import { commentsFor, contentDetail, contentWith, dashboard } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { usePublishedPlatforms } from '@/lib/use-published-platforms';

export default function Inbox() {
  const { post: requested, platform } = useLocalSearchParams<{
    post?: string;
    platform?: Platform;
  }>();
  const published = useQuery(contentWith('published'));
  // A post can be live on one platform while the other failed, so it may not be in the list.
  const [asked] = useQueries({
    queries: [{ ...contentDetail(requested ?? ''), enabled: Boolean(requested) }],
  });

  return (
    <TabScreen title="Inbox">
      <QueryView query={published}>
        {({ data }) => {
          const extra =
            asked.data && !data.some((item) => item.id === asked.data.id) ? [asked.data] : [];
          const posts = [...extra, ...data];
          const current = posts.find((item) => item.id === requested) ?? posts[0];
          return current ? (
            <PostComments
              key={`${current.id}:${platform ?? ''}`}
              post={current}
              posts={posts}
              platform={current.id === requested ? platform : undefined}
            />
          ) : (
            <EmptyState
              icon="chatbubbles-outline"
              title="No comments yet"
              text="Comments appear here once you've published a post."
            />
          );
        }}
      </QueryView>
    </TabScreen>
  );
}

function PostComments({
  post,
  posts,
  platform,
}: {
  post: Content;
  posts: Content[];
  /** The one a link asked for. */
  platform?: Platform;
}) {
  const t = useTheme();
  const client = useQueryClient();
  const { describe } = useTimeZone();
  const [picking, setPicking] = useState(false);
  const { query, platforms, selected, select } = usePublishedPlatforms(
    post.id,
    platform
  );
  const refreshControl = usePullToRefresh(() =>
    Promise.all([
      query.refetch(),
      client.invalidateQueries({ queryKey: ['comments', post.id] }),
    ])
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Device.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenScroll refreshControl={refreshControl}>
        <Card
          label={`Showing comments on: ${captionPreview(post)}. Choose another post`}
          onPress={() => setPicking(true)}
          style={styles.row}
        >
          <PostThumbnail contentId={post.id} />
          <View style={{ flex: 1 }}>
            <Txt variant="label" numberOfLines={1}>
              {captionPreview(post)}
            </Txt>
            <Txt variant="caption" color={t.muted}>
              {describe(post)}
            </Txt>
          </View>
          <Icon name="chevron-down" color={t.muted} />
        </Card>

        <QueryView query={query}>
          {() =>
            selected ? (
              <>
                <PlatformChips platforms={platforms} value={selected} onChange={select} />
                <CommentList key={selected} contentId={post.id} platform={selected} />
              </>
            ) : (
              <EmptyState icon="chatbubble-outline" title="This post isn't live yet" />
            )
          }
        </QueryView>
      </ScreenScroll>

      <Modal
        visible={picking}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPicking(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
          <View style={[styles.row, { paddingLeft: space.lg, paddingRight: space.sm }]}>
            <Txt variant="heading" style={{ flex: 1 }}>
              Choose a post
            </Txt>
            <IconButton name="close" label="Close" onPress={() => setPicking(false)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.sm }}>
            {posts.map((item) => (
              <Card
                key={item.id}
                label={captionPreview(item)}
                style={styles.row}
                onPress={() => {
                  setPicking(false);
                  router.setParams({ post: item.id, platform: undefined });
                }}
              >
                <PostThumbnail contentId={item.id} />
                <Txt variant="label" numberOfLines={2} style={{ flex: 1 }}>
                  {captionPreview(item)}
                </Txt>
                {item.id === post.id ? <Icon name="checkmark" color={t.accent} /> : null}
              </Card>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function CommentList({ contentId, platform }: { contentId: string; platform: Platform }) {
  const query = useInfiniteQuery(commentsFor(contentId, platform));
  return (
    <QueryView query={query}>
      {({ pages }) => {
        const comments = pages.flatMap((page) => page.data);
        return comments.length === 0 ? (
          <EmptyState icon="chatbubble-outline" title="No comments on this post" />
        ) : (
          <>
            {comments.map((item) => (
              <CommentCard key={item.id} contentId={contentId} comment={item} />
            ))}
            {query.hasNextPage ? (
              <Button
                title="Show more comments"
                variant="secondary"
                loading={query.isFetchingNextPage}
                onPress={() => query.fetchNextPage()}
              />
            ) : null}
          </>
        );
      }}
    </QueryView>
  );
}

function CommentText({ comment }: { comment: CommentReply }) {
  const { when } = useTimeZone();
  const t = useTheme();
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space.sm }}>
        <Txt variant="label">{comment.authorName ?? 'Name not shared'}</Txt>
        {comment.postedAt ? (
          <Txt variant="caption" color={t.muted}>
            {when(comment.postedAt)}
          </Txt>
        ) : null}
      </View>
      {comment.message ? (
        <Txt selectable>{comment.message}</Txt>
      ) : (
        <Txt color={t.muted}>Sticker, photo or other comment without text</Txt>
      )}
    </>
  );
}

function CommentCard({ contentId, comment }: { contentId: string; comment: Comment }) {
  const t = useTheme();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const reply = useMutation({
    mutationFn: (message: string) => replyToComment(contentId, comment.id, message),
    onSuccess: () => {
      setText('');
      setOpen(false);
    },
    // Also after an error: Meta may have posted the reply without confirming it.
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['comments', contentId] }),
        client.invalidateQueries({ queryKey: dashboard.queryKey }),
      ]),
  });
  const message = text.trim();

  return (
    <Card style={{ gap: space.sm }}>
      <CommentText comment={comment} />
      {comment.replies.map((item) => (
        <View key={item.id} style={[styles.reply, { borderLeftColor: t.border }]}>
          <CommentText comment={item} />
        </View>
      ))}
      {open ? (
        <View style={{ gap: space.sm }}>
          <Field
            label={`Reply on ${platformName[comment.platform]}`}
            value={text}
            onChangeText={setText}
            error={reply.error?.message}
            maxLength={MAX_REPLY_LENGTH}
            editable={!reply.isPending}
            multiline
            autoFocus
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button
              title="Cancel"
              variant="secondary"
              disabled={reply.isPending}
              onPress={() => {
                setOpen(false);
                reply.reset();
              }}
              style={{ flex: 1 }}
            />
            <Button
              title="Send"
              loading={reply.isPending}
              disabled={!message}
              onPress={() => reply.mutate(message)}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : comment.canReply ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reply to ${comment.authorName ?? 'this comment'}`}
          onPress={() => setOpen(true)}
          style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
        >
          <Txt variant="label" color={t.accent}>
            Reply
          </Txt>
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  reply: { borderLeftWidth: 2, paddingLeft: space.md, gap: 2 },
});
