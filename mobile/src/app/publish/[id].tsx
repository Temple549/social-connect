import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addHours, setMinutes, startOfMinute } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { DateTimeField } from '@/components/date-time-field';
import { QueryView } from '@/components/screen';
import { Button, Chips, EmptyState, Icon, Notice, Txt } from '@/components/ui';
import * as api from '@/lib/api';
import { serverNow } from '@/lib/client';
import { platformName } from '@/lib/format';
import { PUBLISH_NOW_DELAY_MS, publishBlocker } from '@/lib/publishing';
import { accounts, contentDetail, invalidateContent, mediaFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import type { Content, Media, Platform, SocialAccount } from '@/lib/types';

export default function Publish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const content = useQuery(contentDetail(id));
  const media = useQuery(mediaFor(id));
  const connections = useQuery(accounts);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.sheet}>
      <Txt variant="heading">Publish to</Txt>
      <QueryView query={content}>
        {(post) => (
          <QueryView query={media}>
            {(items) => (
              <QueryView query={connections}>
                {(all) => (
                  <PublishForm
                    post={post}
                    media={items}
                    connected={all.filter((account) => account.status === 'connected')}
                  />
                )}
              </QueryView>
            )}
          </QueryView>
        )}
      </QueryView>
    </ScrollView>
  );
}

function PublishForm({
  post,
  media,
  connected,
}: {
  post: Content;
  media: Media[];
  connected: SocialAccount[];
}) {
  const t = useTheme();
  const client = useQueryClient();
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [date, setDate] = useState(() => setMinutes(startOfMinute(addHours(new Date(), 1)), 0));
  // One account per platform is the backend's rule for a post.
  const [chosen, setChosen] = useState<Partial<Record<Platform, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const publish = useMutation({
    mutationFn: (input: api.ScheduleInput) => api.scheduleContent(post.id, input),
    onSuccess: async () => {
      await invalidateContent(client, post.id);
      router.back();
    },
  });

  if (connected.length === 0) {
    return (
      <EmptyState
        icon="link-outline"
        title="No connected accounts"
        text="Your post is saved as a draft. Connect Facebook or Instagram to publish it."
      >
        <Button
          title="Connect accounts"
          onPress={() => {
            router.back();
            router.push('/profile');
          }}
        />
      </EmptyState>
    );
  }

  const submit = () => {
    const targets = Object.entries(chosen).map(([platform, socialAccountId]) => ({
      platform: platform as Platform,
      socialAccountId,
    }));
    if (targets.length === 0) return setProblem('Choose at least one account.');
    if (when === 'later' && date <= serverNow()) {
      return setProblem('Choose a time in the future.');
    }
    setProblem(null);
    const scheduledAt =
      when === 'later' ? date : new Date(serverNow().getTime() + PUBLISH_NOW_DELAY_MS);
    publish.mutate({ scheduledAt: scheduledAt.toISOString(), targets });
  };

  const error = problem ?? publish.error?.message;

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        {connected.map((account) => {
          const blocker = publishBlocker(account.platform, post.caption, media);
          const selected = chosen[account.platform] === account.id;
          return (
            <Pressable
              key={account.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, disabled: blocker !== null }}
              aria-checked={selected}
              accessibilityLabel={`${platformName[account.platform]}, ${account.accountName}${blocker ? `. ${blocker}` : ''}`}
              disabled={blocker !== null || publish.isPending}
              onPress={() =>
                setChosen(({ [account.platform]: _previous, ...others }) =>
                  selected ? others : { ...others, [account.platform]: account.id }
                )
              }
              style={[
                styles.account,
                { backgroundColor: t.surface, borderColor: selected ? t.primary : t.border },
              ]}
            >
              <Icon
                name={account.platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'}
                size={26}
                color={blocker ? t.muted : t.text}
              />
              <View style={{ flex: 1 }}>
                <Txt variant="label" color={blocker ? t.muted : t.text}>
                  {account.accountName}
                </Txt>
                <Txt variant="caption" color={blocker ? t.warning : t.muted}>
                  {blocker ?? platformName[account.platform]}
                </Txt>
              </View>
              {blocker ? null : (
                <Icon
                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  color={selected ? t.accent : t.muted}
                />
              )}
            </Pressable>
          );
        })}
      </View>

      <Chips
        options={[
          { value: 'now', label: 'Now' },
          { value: 'later', label: 'Schedule' },
        ]}
        value={when}
        onChange={setWhen}
      />
      {when === 'later' ? (
        <DateTimeField value={date} onChange={setDate} />
      ) : (
        <Txt variant="caption" color={t.muted}>
          Your post goes out within about a minute.
        </Txt>
      )}

      {error ? <Notice tone="danger" text={error} /> : null}
      <Button
        title={when === 'now' ? 'Publish now' : 'Schedule post'}
        loading={publish.isPending}
        onPress={submit}
      />
      <Button title="Keep as draft" variant="plain" onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: space.xl, gap: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    borderWidth: 1.5,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
});
