'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { getMetaAccounts } from '@/lib/api/social-accounts';
import { APIError } from '@/lib/api/client';
import { getContent, getContentPublications, scheduleContent, ScheduleTarget } from '@/lib/api/content';
import { listMedia } from '@/lib/api/media';
import { checkPost, isPublishable, type PostIssue } from '@/lib/contracts';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PLATFORM_ICONS, PLATFORM_NAMES } from '@/lib/platforms';
import { chooseTime, suggestedFields, type ClockFields } from '@/lib/time-zone';
import { getToken } from '@/lib/auth/session';
import type { SocialAccount } from '@/types/api';
import { PostIssues } from './PostIssues';
import { PostPreview } from './PostPreview';
import { ReelChoice } from './ReelChoice';
import { TimeFields } from './TimeFields';

interface PublishModalProps {
  contentId: string;
  onClose: () => void;
  onSuccess: () => void;
}

type PublishMode = 'now' | 'schedule';

const CHECKBOX = {
  facebook: 'text-blue-600 focus:ring-blue-500',
  instagram: 'text-pink-600 focus:ring-pink-500',
} as const;

/** Unknown permissions are allowed: accounts connected before they were recorded still work. */
const canPublish = (account: SocialAccount) => account.capabilities?.publish !== false;

export function PublishModal({ contentId, onClose, onSuccess }: PublishModalProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<PublishMode>('now');
  /** The account chosen for each platform. A post goes to at most one account per platform. */
  const [selected, setSelected] = useState<Partial<Record<SocialAccount['platform'], string>>>({});
  /** Null until the user chooses; then an earlier choice for this post no longer counts. */
  const [reelChoice, setReelChoice] = useState<boolean | null>(null);
  const { zone, name: zoneName } = useTimeZone();
  const [edited, setEdited] = useState<ClockFields | null>(null);
  const fields = edited ?? suggestedFields(zone);
  const chosenTime = chooseTime(zone, fields);
  const [error, setError] = useState<string | null>(null);
  /** Reasons from the server, if it judged the post differently from this window. */
  const [refused, setRefused] = useState<PostIssue[]>([]);

  const token = getToken();

  const { data: accounts = [], isLoading: accountsLoading } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () => getMetaAccounts(token!),
    enabled: !!token,
  });

  // A platform that already has the post is not offered again
  const { data: publications = [], isLoading: publicationsLoading } = useQuery({
    queryKey: ['publications', contentId],
    queryFn: () => getContentPublications(contentId, token!),
    enabled: !!token,
  });
  const content = useQuery({ queryKey: ['content', contentId], queryFn: () => getContent(contentId) });
  const media = useQuery({ queryKey: ['media', contentId], queryFn: () => listMedia(contentId) });
  const post = content.data && media.data ? { caption: content.data.caption, media: media.data } : undefined;

  const hasVideo = post?.media.some(({ type }) => type === 'video') ?? false;
  const asReel =
    hasVideo && (reelChoice ?? publications.find(({ platform }) => platform === 'facebook')?.asReel ?? false);

  const published = new Set(
    publications.filter(({ status }) => status === 'published').map(({ platform }) => platform)
  );

  const publishMutation = useMutation({
    mutationFn: async (data: { scheduledAt: string; targets: ScheduleTarget[] }) => {
      if (!token) throw new Error('Not authenticated');
      return scheduleContent(contentId, data, token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['content', contentId] });
      queryClient.invalidateQueries({ queryKey: ['content'] });
      onSuccess();
      onClose();
    },
    onError: (err: Error) => {
      const issues = err instanceof APIError ? err.issues : [];
      setRefused(issues);
      // With reasons, each is shown beside its account instead
      setError(issues.length > 0 ? null : err.message || 'Failed to publish content');
      // The post may have changed in another window
      queryClient.invalidateQueries({ queryKey: ['content', contentId] });
      queryClient.invalidateQueries({ queryKey: ['media', contentId] });
    },
  });

  const connectedAccounts = accounts.filter((acc) => acc.status === 'connected');
  const offered = connectedAccounts.filter((acc) => !published.has(acc.platform));

  const hasConnectedAccounts = offered.length > 0;

  const issuesFor = (platform: SocialAccount['platform']): PostIssue[] => {
    const own = post ? checkPost(platform, post, asReel) : [];
    const known = new Set(own.map(({ code }) => code));
    return [...own, ...refused.filter((issue) => issue.platform === platform && !known.has(issue.code))];
  };
  const chosen = offered.filter((account) => selected[account.platform] === account.id);
  const fits = !!post && chosen.every(({ platform }) => isPublishable(issuesFor(platform)));

  const handleToggleAccount = ({ id, platform }: SocialAccount) => {
    setSelected((prev) => ({ ...prev, [platform]: prev[platform] === id ? undefined : id }));
    setError(null);
    setRefused([]);
  };

  const handlePublish = () => {
    const targets: ScheduleTarget[] = chosen.map(({ id, platform }) => ({
      platform,
      socialAccountId: id,
      ...(platform === 'facebook' && asReel ? { asReel } : {}),
    }));

    if (targets.length === 0) {
      setError('Please select at least one account to publish to');
      return;
    }

    if (mode === 'now') {
      // The server decides the time, so a slow request or wrong clock cannot make it "past"
      publishMutation.mutate({ scheduledAt: 'now', targets });
    } else if ('moment' in chosenTime) {
      publishMutation.mutate({ scheduledAt: chosenTime.moment.toISOString(), targets });
    }
  };

  if (accountsLoading || publicationsLoading || content.isLoading || media.isLoading) {
    return (
      <Modal isOpen onClose={onClose} title="Publish Content">
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      </Modal>
    );
  }

  if (!hasConnectedAccounts) {
    return (
      <Modal isOpen onClose={onClose} title="No Connected Accounts">
        <div>
          <p className="text-sm text-gray-600 mb-6">
            {published.size > 0
              ? 'This post is already published to your connected accounts. Connect another account to publish it there.'
              : 'You need to connect at least one social media account before you can publish content.'}
          </p>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button
              onClick={() => (window.location.href = '/dashboard/accounts')}
              className="flex-1"
            >
              Connect Accounts
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={onClose} title="Publish Content">
      <div>
        {/* Mode Selection */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-3">
            When to publish
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              aria-pressed={mode === 'now'}
              onClick={() => setMode('now')}
              className={`p-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                mode === 'now'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
              }`}
            >
              Publish Now
            </button>
            <button
              type="button"
              aria-pressed={mode === 'schedule'}
              onClick={() => setMode('schedule')}
              className={`p-3 rounded-lg border-2 text-sm font-medium transition-colors ${
                mode === 'schedule'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
              }`}
            >
              Schedule
            </button>
          </div>
        </div>

        {mode === 'schedule' && (
          <div className="mb-6">
            <TimeFields
              zone={zone}
              zoneName={zoneName}
              value={fields}
              onChange={setEdited}
              chosen={chosenTime}
            />
          </div>
        )}

        {/* Account Selection */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-gray-700 mb-3">
            Publish to
          </label>
          <div className="space-y-3">
            {offered.map((account) => {
              const allowed = canPublish(account);
              const isChosen = selected[account.platform] === account.id;
              return (
                <div key={account.id} className="rounded-lg border border-gray-200">
                  <label
                    className={`flex items-center p-3 ${allowed ? 'hover:bg-gray-50 cursor-pointer' : 'opacity-60'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChosen}
                      disabled={!allowed}
                      onChange={() => handleToggleAccount(account)}
                      className={`w-4 h-4 border-gray-300 rounded ${CHECKBOX[account.platform]}`}
                    />
                    <span className="ml-3 text-2xl">{PLATFORM_ICONS[account.platform]}</span>
                    <span className="ml-2 min-w-0">
                      <span className="block text-sm font-medium text-gray-900">{PLATFORM_NAMES[account.platform]}</span>
                      <span className="block truncate text-xs text-gray-500">{account.accountName}</span>
                      {!allowed && (
                        <span className="block text-xs text-red-600">
                          Missing permission to publish. Reconnect this account.
                        </span>
                      )}
                    </span>
                  </label>
                  {isChosen && post && (
                    <div className="space-y-3 border-t border-gray-100 p-3">
                      {account.platform === 'facebook' && hasVideo && (
                        <ReelChoice
                          asReel={asReel}
                          onChange={(value) => {
                            setReelChoice(value);
                            setError(null);
                            setRefused([]);
                          }}
                        />
                      )}
                      <PostIssues issues={issuesFor(account.platform)} />
                      <PostPreview account={account} asReel={asReel} {...post} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {(content.error || media.error) && (
          <div className="mb-4">
            <ErrorMessage
              message="The post could not be loaded, so it cannot be checked."
              onRetry={() => {
                content.refetch();
                media.refetch();
              }}
            />
          </div>
        )}
        {error && (
          <div className="mb-4">
            <ErrorMessage message={error} />
          </div>
        )}
        {post && !fits && (
          <p role="status" className="mb-4 text-sm text-gray-700">
            Fix the post, or clear the account it does not fit, to continue.
          </p>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={publishMutation.isPending}
            className="flex-1"
          >
            Cancel
          </Button>
          <Button
            onClick={handlePublish}
            isLoading={publishMutation.isPending}
            disabled={publishMutation.isPending || !fits || (mode === 'schedule' && 'problem' in chosenTime)}
            className="flex-1"
          >
            {mode === 'now' ? 'Publish Now' : 'Schedule'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
