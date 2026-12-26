import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useEffect, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { NotificationLine } from '@/components/notification-line';
import { PostThumbnail } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Card, Icon, Notice, SectionHeader, Txt } from '@/components/ui';
import { DASHBOARD_METRICS, POST_METRICS, type Dashboard, type Platform } from '@/lib/contracts';
import { formatNumber, platformName } from '@/lib/format';
import { accounts, dashboard, invalidateAccounts, notifications } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';

export default function Home() {
  const t = useTheme();
  const client = useQueryClient();
  const { profile, needsOnboarding } = useSession();
  const home = useQuery(dashboard);
  const connections = useQuery(accounts);
  // The bell reports it if these cannot be read.
  const { data: news } = useQuery(notifications);
  const refreshControl = usePullToRefresh(() => invalidateAccounts(client));

  useEffect(() => {
    if (needsOnboarding) router.push('/onboarding');
  }, [needsOnboarding]);

  if (!profile) return null;
  const { user, workspace } = profile;

  return (
    <TabScreen
      eyebrow={workspace.name}
      title={`Hi, ${user.firstName}`}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and connected accounts"
          onPress={() => router.push('/profile')}
          style={[styles.avatar, { backgroundColor: t.accentBg }]}
        >
          <Txt variant="label" color={t.accent} maxFontSizeMultiplier={1.3}>
            {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
          </Txt>
        </Pressable>
      }
    >
      <ScreenScroll refreshControl={refreshControl}>
        {news && news.needsYou.length > 0 ? (
          <Part title="Needs you">
            {news.needsYou.map((line) => (
              <NotificationLine key={line.id} line={line} isNew={line.isNew} />
            ))}
          </Part>
        ) : null}
        {home.data && home.isError ? (
          <Notice
            tone="warning"
            text="This may be out of date."
            action="Try again"
            onPress={() => home.refetch()}
          />
        ) : null}
        <QueryView query={home}>
          {(data) => (
            <>
              {data.latestPosts.length === 0 && connections.data ? (
                <FirstSteps
                  isConnected={connections.data.some(({ status }) => status === 'connected')}
                  data={data}
                />
              ) : null}
              <ComingUp posts={data.comingUp} />
              {data.latestPosts.length > 0 ? (
                <>
                  <LatestPosts posts={data.latestPosts} />
                  <OpenComments comments={data.comments} hasMore={data.moreComments} />
                </>
              ) : null}
              <Drafts drafts={data.drafts} />
            </>
          )}
        </QueryView>
      </ScreenScroll>
    </TabScreen>
  );
}

function Part({
  title,
  link,
  children,
}: PropsWithChildren<{ title: string; link?: { href: Href; label: string } }>) {
  const t = useTheme();
  return (
    <View style={{ gap: space.sm, marginBottom: space.sm }}>
      <SectionHeader
        title={title}
        action={
          link ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={link.label}
              hitSlop={12}
              onPress={() => router.navigate(link.href)}
            >
              <Txt variant="label" color={t.accent}>
                {link.label}
              </Txt>
            </Pressable>
          ) : null
        }
      />
      {children}
    </View>
  );
}

function PostLine({ id, caption, details }: { id: string; caption: string | null; details: string[] }) {
  const t = useTheme();
  const text = caption ?? 'No caption';
  return (
    <Card
      label={[text, ...details].join('. ')}
      onPress={() => router.push(`/post/${id}`)}
      style={styles.row}
    >
      <PostThumbnail contentId={id} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="label" numberOfLines={1}>
          {text}
        </Txt>
        {details.map((detail) => (
          <Txt key={detail} variant="caption" color={t.muted}>
            {detail}
          </Txt>
        ))}
      </View>
    </Card>
  );
}

function ComingUp({ posts }: { posts: Dashboard['comingUp'] }) {
  const t = useTheme();
  const { when } = useTimeZone();
  return (
    <Part title="Coming up" link={{ href: '/content', label: 'All posts' }}>
      {posts.length === 0 ? (
        <Txt color={t.muted}>Nothing is planned. Create a post and choose when it goes out.</Txt>
      ) : null}
      {posts.map(({ id, caption, dueAt, platforms }) => (
        <PostLine
          key={id}
          id={id}
          caption={caption}
          details={[when(dueAt), platforms.map((item) => platformName[item]).join(' and ')]}
        />
      ))}
    </Part>
  );
}

/** For example "Views 128 · Reactions 9". A number that was not reported is never shown as zero. */
function numbersOf(platform: Platform, readings: { name: string; value: number }[]): string {
  if (readings.length === 0) return 'no numbers yet';
  return DASHBOARD_METRICS[platform]
    .map((name) => {
      const label = POST_METRICS[platform].find((metric) => metric.name === name)?.label ?? name;
      const value = readings.find((reading) => reading.name === name)?.value;
      return value === undefined ? `${label} not available` : `${label} ${formatNumber(value)}`;
    })
    .join(' \u00b7 ');
}

function LatestPosts({ posts }: { posts: Dashboard['latestPosts'] }) {
  const { when } = useTimeZone();
  return (
    <Part title="Latest posts" link={{ href: '/insights', label: 'Insights' }}>
      {posts.map(({ id, caption, publications }) => {
        const last = publications
          .map(({ publishedAt }) => publishedAt ?? '')
          .sort()
          .at(-1);
        return (
          <PostLine
            key={id}
            id={id}
            caption={caption}
            details={[
              ...(last ? [when(last)] : []),
              ...publications.map(
                ({ platform, readings }) =>
                  `${platformName[platform]}: ${numbersOf(platform, readings)}`
              ),
            ]}
          />
        );
      })}
    </Part>
  );
}

function OpenComments({
  comments,
  hasMore,
}: {
  comments: Dashboard['comments'];
  hasMore: boolean;
}) {
  const t = useTheme();
  const { when } = useTimeZone();
  return (
    <Part title="Comments to answer" link={{ href: '/inbox', label: 'Inbox' }}>
      {comments.length === 0 ? (
        <Txt color={t.muted}>No comments are waiting for an answer.</Txt>
      ) : null}
      {comments.map(({ id, contentId, platform, authorName, message, postedAt, caption }) => {
        const text = message || 'Sticker, photo or other comment without text';
        const from = [authorName ?? 'Name not shared', platformName[platform], postedAt && when(postedAt)]
          .filter(Boolean)
          .join(' \u00b7 ');
        return (
          <Card
            key={id}
            label={`${text}. ${from}. Open to answer`}
            onPress={() =>
              router.navigate({ pathname: '/inbox', params: { post: contentId, platform } })
            }
            style={{ gap: 2 }}
          >
            <Txt numberOfLines={2}>{text}</Txt>
            <Txt variant="caption" color={t.muted}>
              {from}
            </Txt>
            <Txt variant="caption" color={t.muted} numberOfLines={1}>
              {`On: ${caption ?? 'No caption'}`}
            </Txt>
          </Card>
        );
      })}
      {hasMore ? <Txt color={t.muted}>There are more. These are the newest.</Txt> : null}
      <Txt variant="caption" color={t.muted}>
        From posts of the last 30 days. New comments are read every hour on a post&apos;s first day,
        and at least once a day after that.
      </Txt>
    </Part>
  );
}

function Drafts({ drafts }: { drafts: Dashboard['drafts'] }) {
  const { when } = useTimeZone();
  if (drafts.length === 0) return null;
  return (
    <Part title="Drafts" link={{ href: '/content', label: 'All posts' }}>
      {drafts.map(({ id, caption, updatedAt }) => (
        <PostLine
          key={id}
          id={id}
          caption={caption}
          details={[`Changed ${when(updatedAt).replace(/^[TY]/, (letter) => letter.toLowerCase())}`]}
        />
      ))}
    </Part>
  );
}

/** For a workspace that has not published anything. A step is done when it really happened. */
function FirstSteps({ isConnected, data }: { isConnected: boolean; data: Dashboard }) {
  const t = useTheme();
  const [planned] = data.comingUp;
  const next = planned ?? data.drafts[0];
  const steps: { text: string; detail: string; href: Href; isDone: boolean }[] = [
    {
      text: 'Connect an account',
      detail: 'A Facebook Page or an Instagram account.',
      href: '/profile',
      isDone: isConnected,
    },
    {
      text: 'Create a post',
      detail: 'A photo or video, a caption, or both.',
      href: '/compose',
      isDone: data.hasPosts,
    },
    {
      text: 'Publish it',
      detail: planned ? 'It is planned, and goes out at its time.' : 'Now, or at a time you choose.',
      href: next ? `/post/${next.id}` : '/compose',
      isDone: false,
    },
  ];
  const current = steps.find(({ isDone }) => !isDone);
  return (
    <Part title="First steps">
      <Card style={{ gap: space.lg }}>
        {steps.map(({ text, detail, isDone }, index) => (
          <View key={text} style={styles.row} accessible>
            <View
              style={[styles.number, { backgroundColor: isDone ? t.successBg : t.sunken }]}
              accessibilityElementsHidden
            >
              {isDone ? (
                <Icon name="checkmark" size={18} color={t.success} />
              ) : (
                <Txt variant="caption" style={{ fontWeight: '700' }} maxFontSizeMultiplier={1.3}>
                  {index + 1}
                </Txt>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="label">{isDone ? `${text} \u00b7 Done` : text}</Txt>
              <Txt variant="caption" color={t.muted}>
                {detail}
              </Txt>
            </View>
          </View>
        ))}
        {current ? <Button title={current.text} onPress={() => router.push(current.href)} /> : null}
      </Card>
    </Part>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
