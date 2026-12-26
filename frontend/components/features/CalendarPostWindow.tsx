'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { getContent, unscheduleContent } from '@/lib/api/content';
import { listMedia } from '@/lib/api/media';
import type { CalendarEntry } from '@/lib/calendar';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PLATFORM_NAMES } from '@/lib/platforms';
import type { Content } from '@/types/api';
import { ContentStatusBadge } from './ContentStatusBadge';
import { PostPreview } from './PostPreview';
import { PublicationStatus } from './PublicationStatus';

interface CalendarPostWindowProps {
  entry: CalendarEntry;
  onClose: () => void;
  onChangeTime: () => void;
  onCancelled: (content: Content) => void;
}

export function CalendarPostWindow({ entry, onClose, onChangeTime, onCancelled }: CalendarPostWindowProps) {
  const { id } = entry.post;
  const queryClient = useQueryClient();
  const { name, format } = useTimeZone();
  const content = useQuery({ queryKey: ['content', id], queryFn: () => getContent(id) });
  const media = useQuery({ queryKey: ['media', id], queryFn: () => listMedia(id) });

  const cancel = useMutation({
    mutationFn: () => unscheduleContent(id),
    // Also after a refusal: it usually means that the post has just started
    onSettled: () =>
      Promise.all(
        [['calendar'], ['content'], ['publications', id]].map((queryKey) => queryClient.invalidateQueries({ queryKey }))
      ),
  });
  const lost = entry.publications.filter(({ status, accountName }) => status === 'pending' && accountName === null);

  return (
    <Modal isOpen onClose={onClose} title={`${format(entry.at, 'dayTime')} (${name})`} maxWidth="lg">
      <div className="space-y-4">
        <ContentStatusBadge status={entry.status} />

        <div className="flex flex-wrap items-center gap-3">
          {entry.waitsUntil && (
            <>
              <Button size="sm" onClick={onChangeTime} disabled={cancel.isPending}>
                Change time
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => cancel.mutate(undefined, { onSuccess: onCancelled })}
                isLoading={cancel.isPending}
              >
                Cancel schedule
              </Button>
            </>
          )}
          <Link
            href={`/dashboard/content/${id}`}
            className="rounded px-1 py-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            Open post
          </Link>
        </div>

        {cancel.error && (
          <div role="alert">
            <ErrorMessage message={cancel.error.message} />
          </div>
        )}
        {lost.length > 0 && (
          <p className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-900">
            The {lost.map(({ platform }) => PLATFORM_NAMES[platform]).join(' and ')} account of this post is no longer
            connected, so it cannot go out there. Cancel the schedule, then schedule it again with a connected account.
          </p>
        )}

        <PublicationStatus contentId={id} />

        {content.data && media.data ? (
          entry.publications.map(({ id: publicationId, platform, accountName }) => (
            <PostPreview
              key={publicationId}
              account={{ platform, accountName: accountName ?? 'Disconnected account' }}
              caption={content.data.caption}
              media={media.data}
            />
          ))
        ) : content.error || media.error ? (
          <ErrorMessage
            message="The preview could not be loaded."
            onRetry={() => {
              content.refetch();
              media.refetch();
            }}
          />
        ) : (
          <LoadingSpinner size="sm" />
        )}
      </div>
    </Modal>
  );
}
