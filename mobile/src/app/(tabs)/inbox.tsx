import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform as Device, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostThumbnail } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Card, Chips, EmptyState, Field, Icon, IconButton, Txt } from '@/components/ui';
import { replyToComment } from '@/lib/api';
import { captionPreview, describeWhen, platformName } from '@/lib/format';
import { commentsFor, contentList, publicationsFor } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import type { Comment, Content, Platform } from '@/lib/types';

const MAX_REPLY = 2000;

export default function Inbox() {
  const { post: requested } = useLocalSearchParams<{ post?: string }>();
  const query = useQuery(contentList);

  return (
    <TabScreen title="Inbox">
      <QueryView query={query}>
        {(items) => {
          // A post can be live on one platform while the other failed, so include what was asked for.
          const posts = items.filter((item) => item.status === 'published' || item.id === requested);
          const current = posts.find((item) => item.id === requested) ?? posts[0];
          return current ? (
            <PostComments key={current.id} post={current} posts={posts} />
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

function PostComments({ post, posts }: { post: Content; posts: Content[] }) {
  const t = useTheme();
  const [picking, setPicking] = useState(false);
  const [preferred, setPreferred] = useState<Platform | null>(null);
  const publications = useQuery(publicationsFor(post.id));
  const live = (publications.data ?? [])
    .filter((item) => item.status === 'published')
    .map((item) => item.platform);
  const platform = preferred && live.includes(preferred) ? preferred : live[0];
  const comments = useQuery({
    ...commentsFor(post.id, platform ?? 'facebook'),
    enabled: platform !== undefined,
  });
  const refreshControl = usePullToRefresh(async () => {
    await publications.refetch();
    if (platform) await comments.refetch();
  });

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
              {describeWhen(post)}
            </Txt>
          </View>
          <Icon name="chevron-down" color={t.muted} />
        </Card>

        <QueryView query={publications}>
          {() =>
            platform ? (
              <>
                {live.length > 1 ? (
                  <Chips
                    options={live.map((value) => ({ value, label: platformName[value] }))}
                    value={platform}
                    onChange={setPreferred}
                  />
                ) : (
                  <Txt variant="caption" color={t.muted}>
                    {platformName[platform]}
                  </Txt>
                )}
                <QueryView query={comments}>
                  {(items) =>
                    items.length === 0 ? (
                      <EmptyState icon="chatbubble-outline" title="No comments on this post" />
                    ) : (
                      items.map((item) => (
                        <CommentCard key={item._id} contentId={post.id} comment={item} />
                      ))
                    )
                  }
                </QueryView>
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
                  router.setParams({ post: item.id });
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

function CommentCard({ contentId, comment }: { contentId: string; comment: Comment }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // The platforms only return top-level comments, so remember what was just sent.
  const [sent, setSent] = useState<string[]>([]);
  const reply = useMutation({
    mutationFn: (message: string) => replyToComment(contentId, comment._id, message),
    onSuccess: (_result, message) => {
      setSent((current) => [...current, message]);
      setText('');
      setOpen(false);
    },
  });
  const message = text.trim();

  return (
    <Card style={{ gap: space.sm }}>
      <Txt variant="label">{comment.authorName ?? `${platformName[comment.platform]} user`}</Txt>
      <Txt selectable>{comment.message}</Txt>
      {sent.map((item, index) => (
        <View key={index} style={[styles.reply, { borderLeftColor: t.border }]}>
          <Txt variant="caption" color={t.muted}>
            You replied
          </Txt>
          <Txt>{item}</Txt>
        </View>
      ))}
      {open ? (
        <View style={{ gap: space.sm }}>
          <Field
            label={`Reply on ${platformName[comment.platform]}`}
            value={text}
            onChangeText={setText}
            error={reply.error?.message}
            maxLength={MAX_REPLY}
            multiline
            autoFocus
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title="Cancel" variant="secondary" onPress={() => setOpen(false)} style={{ flex: 1 }} />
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
  reply: { borderLeftWidth: 2, paddingLeft: space.md },
});
