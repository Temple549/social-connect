import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addHours, setMinutes, startOfMinute } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { DateTimeField } from '@/components/date-time-field';
import { QueryView } from '@/components/screen';
import { Button, Chips, EmptyState, Icon, Notice, Txt } from '@/components/ui';
import { scheduleContent } from '@/lib/api';
import type {
  Content,
  Media,
  Platform,
  Publication,
  ScheduleContentInput,
  SocialAccount,
} from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { mediaBlocker, permissionBlocker } from '@/lib/publishing';
import { accounts, contentDetail, invalidateContent, mediaFor, publicationsFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';

export default function Publish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const content = useQuery(contentDetail(id));
  const media = useQuery(mediaFor(id));
  const connections = useQuery(accounts);
  const publications = useQuery(publicationsFor(id));

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={styles.sheet}>
      <Txt variant="heading">Publish to</Txt>
      <QueryView query={content}>
        {(post) => (
          <QueryView query={media}>
            {(items) => (
              <QueryView query={publications}>
                {(earlier) => (
                  <QueryView query={connections}>
                    {(all) => (
                      <PublishForm post={post} media={items} earlier={earlier} accounts={all} />
                    )}
                  </QueryView>
                )}
              </QueryView>
            )}
          </QueryView>
        )}
      </QueryView>
    </ScrollView>
  );
}

/** The accounts this post is already set to go to, so rescheduling keeps them. */
function currentTargets(post: Content, earlier: Publication[], offered: SocialAccount[]) {
  if (post.status === 'draft') return {};
  const chosen: Partial<Record<Platform, string>> = {};
  for (const { platform, socialAccount } of earlier) {
    if (offered.some(({ id }) => id === socialAccount)) chosen[platform] = socialAccount;
  }
  return chosen;
}

function PublishForm({
  post,
  media,
  earlier,
  accounts: all,
}: {
  post: Content;
  media: Media[];
  earlier: Publication[];
  accounts: SocialAccount[];
}) {
  const t = useTheme();
  const client = useQueryClient();
  // A platform that already has the post is not offered again.
  const published = new Set(
    earlier.filter(({ status }) => status === 'published').map(({ platform }) => platform)
  );
  const offered = all.filter(
    ({ status, platform }) => status === 'connected' && !published.has(platform)
  );
  const isRescheduling = post.status === 'scheduled';

  const [when, setWhen] = useState<'now' | 'later'>(isRescheduling ? 'later' : 'now');
  const [date, setDate] = useState(() =>
    isRescheduling && post.scheduledAt
      ? new Date(post.scheduledAt)
      : setMinutes(startOfMinute(addHours(new Date(), 1)), 0)
  );
  // A post goes to at most one account per platform.
  const [chosen, setChosen] = useState(() => currentTargets(post, earlier, offered));
  const [problem, setProblem] = useState<string | null>(null);

  const publish = useMutation({
    mutationFn: (input: ScheduleContentInput) => scheduleContent(post.id, input),
    onSuccess: async () => {
      await invalidateContent(client, post.id);
      router.back();
    },
  });

  if (offered.length === 0) {
    return (
      <EmptyState
        icon="link-outline"
        title="No account to publish to"
        text={
          published.size > 0
            ? 'This post is already on your connected accounts.'
            : 'Your post is saved. Connect Facebook or Instagram to publish it.'
        }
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

  const blockerFor = (account: SocialAccount) =>
    permissionBlocker(account) ?? mediaBlocker(account.platform, post.caption, media);

  const submit = () => {
    const targets = offered
      .filter((account) => chosen[account.platform] === account.id && !blockerFor(account))
      .map(({ id, platform }) => ({ platform, socialAccountId: id }));
    if (targets.length === 0) return setProblem('Choose at least one account.');
    if (when === 'later' && date <= new Date()) {
      return setProblem('Choose a time in the future.');
    }
    setProblem(null);
    publish.mutate({ scheduledAt: when === 'now' ? 'now' : date.toISOString(), targets });
  };

  const error = problem ?? publish.error?.message;

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        {offered.map((account) => {
          const blocker = blockerFor(account);
          const selected = !blocker && chosen[account.platform] === account.id;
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
      {when === 'later' ? <DateTimeField value={date} onChange={setDate} /> : null}

      {error ? <Notice tone="danger" text={error} /> : null}
      <Button
        title={when === 'now' ? 'Publish now' : isRescheduling ? 'Save new time' : 'Schedule post'}
        loading={publish.isPending}
        onPress={submit}
      />
      <Button
        title={post.status === 'draft' ? 'Keep as draft' : 'Close'}
        variant="plain"
        onPress={() => router.back()}
      />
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
