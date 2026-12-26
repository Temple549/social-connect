import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { InstagramCopy } from '@/components/instagram-copy';
import { PostIssues } from '@/components/post-issues';
import { PostPreview } from '@/components/post-preview';
import { ReelChoice } from '@/components/reel-choice';
import { QueryView } from '@/components/screen';
import { TimeFields } from '@/components/time-fields';
import { Button, Chips, EmptyState, Icon, Notice, Txt } from '@/components/ui';
import { scheduleContent } from '@/lib/api';
import { ApiError } from '@/lib/client';
import {
  checkPost,
  isPublishable,
  type Content,
  type Media,
  type Platform,
  type PostIssue,
  type Publication,
  type ScheduleContentInput,
  type SocialAccount,
} from '@/lib/contracts';
import {
  chooseTime,
  fieldsAt,
  suggestedFields,
  type ClockFields,
} from '@/lib/contracts/zoned-time';
import { platformName } from '@/lib/format';
import { actionsFor, permissionBlocker } from '@/lib/publishing';
import {
  accounts,
  contentDetail,
  invalidateContent,
  mediaFor,
  publicationsFor,
} from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';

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
    earlier.filter(({ status }) => status === 'published').map(({ platform }) => platform),
  );
  const offered = all.filter(
    ({ status, platform }) => status === 'connected' && !published.has(platform),
  );
  const isRescheduling = post.status === 'scheduled';

  const [when, setWhen] = useState<'now' | 'later'>(isRescheduling ? 'later' : 'now');
  const { zone, name: zoneName } = useTimeZone();
  const [edited, setEdited] = useState<ClockFields | null>(null);
  const [suggested] = useState(() =>
    isRescheduling && post.scheduledAt ? new Date(post.scheduledAt) : null,
  );
  const fields = edited ?? (suggested ? fieldsAt(zone, suggested) : suggestedFields(zone));
  const time = chooseTime(zone, fields);
  // A post goes to at most one account per platform.
  const [chosen, setChosen] = useState(() => currentTargets(post, earlier, offered));
  const [problem, setProblem] = useState<string | null>(null);
  /** Null until the person chooses; then an earlier choice for this post no longer counts. */
  const [reelChoice, setReelChoice] = useState<boolean | null>(null);
  const hasVideo = media.some(({ type }) => type === 'video');
  const wasReel = earlier.some(({ platform, asReel }) => platform === 'facebook' && asReel);
  const asReel = hasVideo && (reelChoice ?? wasReel);

  const publish = useMutation({
    mutationFn: (input: ScheduleContentInput) => scheduleContent(post.id, input),
    onSuccess: async () => {
      await invalidateContent(client, post.id);
      router.back();
    },
    // The post may have been changed somewhere else.
    onError: () => invalidateContent(client, post.id),
  });
  /** Reasons from the server, if it judged the post differently from this phone. */
  const refused = publish.error instanceof ApiError ? publish.error.issues : [];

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

  const issuesFor = (platform: Platform): PostIssue[] => {
    const own = checkPost(platform, { caption: post.caption, media }, asReel);
    const known = new Set(own.map(({ code }) => code));
    return [
      ...own,
      ...refused.filter((issue) => issue.platform === platform && !known.has(issue.code)),
    ];
  };
  const selection = offered.filter(
    (account) => chosen[account.platform] === account.id && !permissionBlocker(account),
  );
  const fits = selection.every(({ platform }) => isPublishable(issuesFor(platform)));

  const submit = () => {
    const targets = selection.map(({ id, platform }) => ({
      platform,
      socialAccountId: id,
      ...(platform === 'facebook' && asReel ? { asReel } : {}),
    }));
    if (targets.length === 0) return setProblem('Choose at least one account.');
    setProblem(null);
    if (when === 'now') publish.mutate({ scheduledAt: 'now', targets });
    else if ('moment' in time) publish.mutate({ scheduledAt: time.moment.toISOString(), targets });
  };

  // With reasons, each is shown beside its account instead.
  const error = problem ?? (refused.length > 0 ? undefined : publish.error?.message);

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.sm }}>
        {offered.map((account) => {
          const blocker = permissionBlocker(account);
          const selected = !blocker && chosen[account.platform] === account.id;
          return (
            <View key={account.id} style={{ gap: space.sm }}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected, disabled: blocker !== null }}
                aria-checked={selected}
                accessibilityLabel={`${platformName[account.platform]}, ${account.accountName}${blocker ? `. ${blocker}` : ''}`}
                disabled={blocker !== null || publish.isPending}
                onPress={() => {
                  publish.reset();
                  setProblem(null);
                  setChosen(({ [account.platform]: _previous, ...others }) =>
                    selected ? others : { ...others, [account.platform]: account.id },
                  );
                }}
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
              {selected ? (
                <>
                  {account.platform === 'facebook' && hasVideo ? (
                    <ReelChoice
                      asReel={asReel}
                      disabled={publish.isPending}
                      onChange={(value) => {
                        publish.reset();
                        setReelChoice(value);
                      }}
                    />
                  ) : null}
                  <PostIssues issues={issuesFor(account.platform)} />
                  {account.platform === 'instagram' && actionsFor(post.status).canEdit ? (
                    <InstagramCopy post={post} media={media} />
                  ) : null}
                  <PostPreview
                    account={account}
                    caption={post.caption}
                    media={media}
                    asReel={asReel}
                  />
                </>
              ) : null}
            </View>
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
        <TimeFields zoneName={zoneName} value={fields} onChange={setEdited} chosen={time} />
      ) : null}

      {error ? <Notice tone="danger" text={error} /> : null}
      {fits ? null : (
        <Notice
          tone="warning"
          text="Fix the post, or clear the account it doesn't fit, to continue."
          {...(actionsFor(post.status).canEdit
            ? {
                action: 'Edit post',
                onPress: () => {
                  router.back();
                  router.push({ pathname: '/compose', params: { id: post.id } });
                },
              }
            : {})}
        />
      )}
      <Button
        title={when === 'now' ? 'Publish now' : isRescheduling ? 'Save' : 'Schedule post'}
        loading={publish.isPending}
        disabled={!fits || (when === 'later' && 'problem' in time)}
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
