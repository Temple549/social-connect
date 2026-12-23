'use client';

import { useQuery } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getContentPublications } from '@/lib/api/content';
import { Publication } from '@/types/api';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { format } from 'date-fns';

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

const statusConfig = {
  pending: {
    label: 'Pending',
    color: 'bg-yellow-100 text-yellow-800',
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
};

export function PublicationStatus({ contentId }: PublicationStatusProps) {
  const token = getToken();

  const { data: publications, isLoading } = useQuery<Publication[]>({
    queryKey: ['publications', contentId],
    queryFn: () => getContentPublications(contentId, token!),
    enabled: !!token,
    // Poll every 10 seconds while an outcome is still expected
    refetchInterval: (query) => {
      const hasPending = query.state.data?.some(
        (p) => p.status === 'pending' || p.status === 'publishing' || p.nextAttemptAt !== null
      );
      return hasPending ? 10000 : false;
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
                  <p className="text-sm font-medium text-gray-900">{platform.name}</p>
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
                      Published {format(new Date(publication.publishedAt), 'MMM d, h:mm a')}
                    </p>
                  )}

                  {publication.nextAttemptAt && (
                    <p className="text-xs text-gray-500 mt-1">
                      Next attempt {format(new Date(publication.nextAttemptAt), 'MMM d, h:mm a')}
                    </p>
                  )}

                  {publication.status === 'failed' && publication.error && (
                    <p className="text-xs text-red-600 mt-1">{publication.error.message}</p>
                  )}

                  {publication.nextAttemptAt && publication.attempts > 0 && (
                    <p className="text-xs text-gray-500 mt-1">
                      Attempt {publication.attempts} of 3
                    </p>
                  )}
                </div>
              </div>

              {publication.status === 'published' && publication.platformPostId && (
                <a
                  href={getPlatformUrl(publication.platform, publication.platformPostId)}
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
    </div>
  );
}

function getPlatformUrl(platform: string, postId: string): string {
  if (platform === 'facebook') {
    return `https://facebook.com/${postId}`;
  }
  if (platform === 'instagram') {
    return `https://instagram.com/p/${postId}`;
  }
  return '#';
}
