'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getContentPublications, resolvePublication } from '@/lib/api/content';
import { Publication } from '@/types/api';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useTimeZone } from '@/lib/hooks/useTimeZone';

interface PublicationStatusProps {
  contentId: string;
}

const platformConfig = {
  facebook: {
    name: 'Facebook',
    icon: '📘',
    color: 'text-blue-600',
  },
  instagram: {
    name: 'Instagram',
    icon: '📷',
    color: 'text-pink-600',
  },
};

const statusConfig: Record<Publication['status'], { label: string; color: string; icon: string }> = {
  pending: {
    label: 'Scheduled',
    color: 'bg-blue-100 text-blue-800',
    icon: '⏳',
  },
  queued: {
    label: 'Queued',
    color: 'bg-blue-100 text-blue-800',
    icon: '⏳',
  },
  publishing: {
    label: 'Publishing',
    color: 'bg-blue-100 text-blue-800',
    icon: '⏳',
  },
  published: {
    label: 'Published',
    color: 'bg-green-100 text-green-800',
    icon: '✓',
  },
  failed: {
    label: 'Failed',
    color: 'bg-red-100 text-red-800',
    icon: '✗',
  },
  needs_review: {
    label: 'Needs review',
    color: 'bg-yellow-100 text-yellow-800',
    icon: '?',
  },
};

const POLL_MS = 10_000;
/** The link to a new post is saved shortly after the post itself. */
const LINK_WAIT_MS = 60_000;

function isExpectingNews({ status, platformUrl, publishedAt }: Publication): boolean {
  if (status === 'published') {
    return !platformUrl && !!publishedAt && Date.now() - Date.parse(publishedAt) < LINK_WAIT_MS;
  }
  return status === 'pending' || status === 'queued' || status === 'publishing';
}

export function PublicationStatus({ contentId }: PublicationStatusProps) {
  const token = getToken();
  const queryClient = useQueryClient();
  const { format } = useTimeZone();

  const { data: publications, isLoading } = useQuery<Publication[]>({
    queryKey: ['publications', contentId],
    queryFn: () => getContentPublications(contentId, token!),
    enabled: !!token,
    refetchInterval: (query) => (query.state.data?.some(isExpectingNews) ? POLL_MS : false),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'published' | 'not_published' }) =>
      resolvePublication(id, outcome),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['publications', contentId] });
      queryClient.invalidateQueries({ queryKey: ['content'] });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <LoadingSpinner size="sm" />
        <span>Loading publication status...</span>
      </div>
    );
  }

  if (!publications || publications.length === 0) {
    return null;
  }

  return (
    <div className="border-t border-gray-200 pt-4">
      <h3 className="text-sm font-medium text-gray-700 mb-3">Publication Status</h3>
      <div className="space-y-3">
        {publications.map((publication) => {
          const platform = platformConfig[publication.platform];
          const status = statusConfig[publication.status];

          return (
            <div
              key={publication.id}
              className="flex items-start justify-between p-3 bg-gray-50 rounded-lg"
            >
              <div className="flex items-start gap-3">
                <span className={`text-xl ${platform.color}`}>{platform.icon}</span>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {platform.name}
                    {publication.asReel && ' Reel'}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${status.color}`}
                    >
                      <span>{status.icon}</span>
                      {status.label}
                    </span>
                  </div>

                  {publication.status === 'published' && publication.publishedAt && (
                    <p className="text-xs text-gray-500 mt-1">
                      Published {format(publication.publishedAt, 'shortDateTime')}
                    </p>
                  )}

                  {publication.nextAttemptAt && (
                    <p className="text-xs text-gray-500 mt-1">
                      Next attempt {format(publication.nextAttemptAt, 'shortDateTime')}
                    </p>
                  )}

                  {publication.error && (
                    <p
                      className={`text-xs mt-1 ${
                        publication.status === 'failed' ? 'text-red-600' : 'text-gray-600'
                      }`}
                    >
                      {publication.error.message}
                    </p>
                  )}

                  {publication.status === 'needs_review' && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(['published', 'not_published'] as const).map((outcome) => (
                        <Button
                          key={outcome}
                          size="sm"
                          variant="secondary"
                          disabled={resolveMutation.isPending}
                          onClick={() => resolveMutation.mutate({ id: publication.id, outcome })}
                        >
                          {outcome === 'published' ? 'It was published' : 'It was not published'}
                        </Button>
                      ))}
                    </div>
                  )}

                  {publication.nextAttemptAt && publication.attempts > 0 && (
                    <p className="text-xs text-gray-500 mt-1">
                      Tried {publication.attempts} {publication.attempts === 1 ? 'time' : 'times'}
                    </p>
                  )}
                </div>
              </div>

              {publication.status === 'published' && publication.platformUrl && (
                <a
                  href={publication.platformUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 hover:text-blue-700"
                >
                  View Post →
                </a>
              )}
            </div>
          );
        })}
      </div>
      {resolveMutation.error && (
        <p role="alert" className="mt-3 text-sm text-red-700">{resolveMutation.error.message}</p>
      )}
    </div>
  );
}
