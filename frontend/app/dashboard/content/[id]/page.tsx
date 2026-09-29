'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getContent, updateContent, scheduleContent } from '@/lib/api/content';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { MediaUpload } from '@/components/features/MediaUpload';
import { MediaList } from '@/components/features/MediaList';
import { PublishModal } from '@/components/features/PublishModal';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { Comments } from '@/components/features/Comments';
import { ContentInsights } from '@/components/features/ContentInsights';

// Content pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';
import { format } from 'date-fns';

export default function ContentDetailPage() {
  const router = useRouter();
  const params = useParams();
  const queryClient = useQueryClient();
  const contentId = params.id as string;

  const [caption, setCaption] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: content, isLoading, error } = useQuery({
    queryKey: ['content', contentId],
    queryFn: () => getContent(contentId),
  });

  useEffect(() => {
    if (content) {
      setCaption(content.caption || '');
    }
  }, [content]);

  const updateMutation = useMutation({
    mutationFn: (data: { caption?: string }) => updateContent(contentId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['content', contentId] });
      queryClient.invalidateQueries({ queryKey: ['content'] });
      setIsEditing(false);
      setServerError(null);
    },
    onError: (error: Error) => {
      setServerError(error.message);
    },
  });

  const handleSave = () => {
    setServerError(null);
    updateMutation.mutate({ caption: caption.trim() || undefined });
  };

  const handleCancel = () => {
    setCaption(content?.caption || '');
    setIsEditing(false);
    setServerError(null);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !content) {
    return (
      <ErrorMessage
        message={error instanceof Error ? error.message : 'Failed to load content'}
        onRetry={() => router.push('/dashboard/content')}
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => router.push('/dashboard/content')}
            className="ml-3"
          >
            Back to Content
          </Button>
        }
      />
    );
  }

  const getStatusBadge = (status: string) => {
    const styles = {
      draft: 'bg-gray-100 text-gray-800',
      scheduled: 'bg-blue-100 text-blue-800',
      published: 'bg-green-100 text-green-800',
    };
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
          styles[status as keyof typeof styles] || styles.draft
        }`}
      >
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <Button
          variant="ghost"
          onClick={() => router.push('/dashboard/content')}
          className="mb-4"
        >
          ← Back to Content
        </Button>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-900">Content Details</h1>
          <div className="flex items-center gap-3">
            {getStatusBadge(content.status)}
            {content.status === 'draft' && (
              <Button
                size="sm"
                onClick={() => setShowScheduleModal(true)}
              >
                Schedule
              </Button>
            )}
          </div>
        </div>
      </div>

      {serverError && (
        <div className="mb-6">
          <ErrorMessage
            message={serverError}
            onRetry={() => setServerError(null)}
          />
        </div>
      )}

      <div className="bg-white shadow sm:rounded-lg">
        <div className="px-4 py-5 sm:p-6 space-y-6">
          {/* Metadata */}
          <div className="border-b border-gray-200 pb-4">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium text-gray-500">Created</dt>
                <dd className="mt-1 text-sm text-gray-900">
                  {format(new Date(content.createdAt), 'MMM d, yyyy h:mm a')}
                </dd>
              </div>
              {content.scheduledAt && (
                <div>
                  <dt className="text-sm font-medium text-gray-500">Scheduled For</dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {format(new Date(content.scheduledAt), 'MMM d, yyyy h:mm a')}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Caption */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-medium text-gray-700">
                Caption
              </label>
              {!isEditing && content.status === 'draft' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                >
                  Edit
                </Button>
              )}
            </div>

            {isEditing ? (
              <>
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={6}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Write your caption here..."
                />
                <div className="mt-3 flex gap-3">
                  <Button
                    size="sm"
                    onClick={handleSave}
                    isLoading={updateMutation.isPending}
                    disabled={updateMutation.isPending}
                  >
                    Save Changes
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleCancel}
                    disabled={updateMutation.isPending}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-gray-900 whitespace-pre-wrap">
                {content.caption || <em className="text-gray-400">No caption</em>}
              </p>
            )}
          </div>

          {/* Media Section */}
          <div className="border-t border-gray-200 pt-4">
            <h3 className="text-sm font-medium text-gray-700 mb-4">Media</h3>
            
            {content.status === 'draft' && (
              <div className="mb-6">
                <MediaUpload contentId={content.id} />
              </div>
            )}
            
            <MediaList contentId={content.id} />
          </div>

          {/* Publication Status */}
          {(content.status === 'scheduled' || content.status === 'published') && (
            <PublicationStatus contentId={content.id} />
          )}

          {/* Performance Insights */}
          {content.status === 'published' && (
            <ContentInsights contentId={content.id} />
          )}
        </div>
      </div>

      {/* Comments Section */}
      {content.status === 'published' && (
        <div className="mt-6">
          <Comments contentId={content.id} />
        </div>
      )}

      {/* Schedule Modal Placeholder */}
      {showScheduleModal && (
        <PublishModal
          contentId={contentId}
          onClose={() => setShowScheduleModal(false)}
          onSuccess={() => {
            setShowScheduleModal(false);
            queryClient.invalidateQueries({ queryKey: ['content', contentId] });
          }}
        />
      )}
    </div>
  );
}
