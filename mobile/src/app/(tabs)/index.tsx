import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { PostCard } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Button, Card, EmptyState, Notice, SectionHeader, Txt } from '@/components/ui';
import { platformName } from '@/lib/format';
import { accounts, contentList } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import type { Content } from '@/lib/types';

const PREVIEW_COUNT = 3;

export default function Home() {
  const t = useTheme();
  const client = useQueryClient();
  const { profile, needsOnboarding } = useSession();
  const content = useQuery(contentList);
  const connections = useQuery(accounts);
  const refreshControl = usePullToRefresh(() =>
    Promise.all([
      client.invalidateQueries({ queryKey: contentList.queryKey }),
      client.invalidateQueries({ queryKey: accounts.queryKey }),
    ])
  );

  useEffect(() => {
    if (needsOnboarding) router.push('/onboarding');
  }, [needsOnboarding]);

  if (!profile) return null;
  const { user, workspace } = profile;
  const broken = connections.data?.filter((account) => account.status !== 'connected') ?? [];

  return (
    <TabScreen
      eyebrow={workspace.name}
      title={`Hi, ${user.firstName}`}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profile and connected accounts"
          onPress={() => router.push('/profile')}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: t.accentBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Txt variant="label" color={t.accent}>
            {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
          </Txt>
        </Pressable>
      }
    >
      <ScreenScroll refreshControl={refreshControl}>
        {broken.map((account) => (
          <Notice
            key={account.id}
            tone="warning"
            text={`${platformName[account.platform]} (${account.accountName}) needs reconnecting.`}
            action="Fix"
            onPress={() => router.push('/profile')}
          />
        ))}
        {connections.data?.length === 0 ? (
          <Card style={{ gap: space.md }}>
            <Txt variant="label">Connect Facebook or Instagram</Txt>
            <Txt color={t.muted}>You need at least one connected account to publish.</Txt>
            <Button title="Connect accounts" onPress={() => router.push('/profile')} />
          </Card>
        ) : null}
        <QueryView query={content}>{(items) => <Overview items={items} />}</QueryView>
      </ScreenScroll>
    </TabScreen>
  );
}

function Overview({ items }: { items: Content[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon="create-outline"
        title="Create your first post"
        text="Add a photo and caption, then publish it now or schedule it for later."
      >
        <Button title="Create post" icon="add" onPress={() => router.push('/compose')} />
      </EmptyState>
    );
  }

  const upNext = items
    .filter((item) => item.status === 'scheduled')
    .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  const drafts = items.filter((item) => item.status === 'draft');
  const published = items.filter((item) => item.status === 'published');

  return (
    <>
      <Section title="Up next" items={upNext} empty="Nothing scheduled." />
      {drafts.length > 0 ? <Section title="Drafts" items={drafts} /> : null}
      {published.length > 0 ? <Section title="Recently published" items={published} /> : null}
    </>
  );
}

function Section({ title, items, empty }: { title: string; items: Content[]; empty?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader
        title={title}
        action={
          items.length > PREVIEW_COUNT ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`See all: ${title}`}
              hitSlop={12}
              onPress={() => router.navigate('/content')}
            >
              <Txt variant="label" color={t.accent}>
                See all
              </Txt>
            </Pressable>
          ) : null
        }
      />
      {items.slice(0, PREVIEW_COUNT).map((item) => (
        <PostCard key={item.id} content={item} />
      ))}
      {items.length === 0 && empty ? <Txt color={t.muted}>{empty}</Txt> : null}
    </View>
  );
}
