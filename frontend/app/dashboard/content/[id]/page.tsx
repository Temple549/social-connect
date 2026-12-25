'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useIsMutating, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteContent, getContent, unscheduleContent, updateContent } from '@/lib/api/content';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { ContentStatusBadge } from '@/components/features/ContentStatusBadge';
import { MediaUpload } from '@/components/features/MediaUpload';
import { MediaList } from '@/components/features/MediaList';
import { PostReadiness } from '@/components/features/PostReadiness';
import { PublishModal } from '@/components/features/PublishModal';
import { PublicationStatus } from '@/components/features/PublicationStatus';
import { Comments } from '@/components/features/Comments';
import { ContentInsights } from '@/components/features/ContentInsights';
import { uploadKey } from '@/lib/api/media';
import { usePublishedPlatforms } from '@/lib/hooks/usePublishedPlatforms';
import { useTimeZone } from '@/lib/hooks/useTimeZone';

// Content pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

/** Comments and numbers exist once one platform has the post, also if the other failed or still waits. */
function OncePublished({ contentId, children }: { contentId: string; children: ReactNode }) {
  const { platforms } = usePublishedPlatforms(contentId);
  return platforms.length > 0 ? <>{children}</> : null;
}

export default function ContentDetailPage() {
  const router = useRouter();
  const params = useParams();
  const queryClient = useQueryClient();
  const contentId = params.id as string;

  const [caption, setCaption] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const { name: zoneName, format } = useTimeZone();
  // Publishing now would leave the image out
  const isUploading = useIsMutating({ mutationKey: uploadKey(contentId) }) > 0;

  const { data: content, isLoading, error } = useQuery({
    queryKey: ['content', contentId],
    queryFn: () => getContent(contentId),
    // Keep up with the publisher while an outcome is expected
    refetchInterval: (query) =>
      ['scheduled', 'queued', 'publishing'].includes(query.state.data?.status ?? '') ? 10_000 : false,
  });

  useEffect(() => {
    if (content && !isEditing) {
      setCaption(content.caption || '');
    }
  }, [content, isEditing]);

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

  const deleteMutation = useMutation({
    mutationFn: () => deleteContent(contentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['content', 'list'] });
      router.push('/dashboard/content');
    },
    onError: (error: Error) => {
      setServerError(error.message);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => unscheduleContent(contentId),
    onError: (error: Error) => {
      setServerError(error.message);
    },
    // Also after a refusal: it usually means the post has just started publishing
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['content'] });
      queryClient.invalidateQueries({ queryKey: ['publications', contentId] });
    },
  });

  const handleSave = () => {
    setServerError(null);
    updateMutation.mutate({ caption: caption.trim() });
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

  const canEdit = content.status === 'draft' || content.status === 'failed';
  const scheduleLabel = { draft: 'Publish or schedule', scheduled: 'Reschedule', failed: 'Reschedule' }[
    content.status as string
  ];

  const handleDelete = () => {
    if (window.confirm('Delete this post and its media? This cannot be undone.')) {
      setServerError(null);
      deleteMutation.mutate();
    }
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
            <ContentStatusBadge status={content.status} />
            {scheduleLabel && (
              <Button size="sm" onClick={() => setShowScheduleModal(true)} disabled={isUploading}>
                {scheduleLabel}
              </Button>
            )}
            {(content.status === 'scheduled' || content.status === 'queued') && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setServerError(null);
                  cancelMutation.mutate();
                }}
                isLoading={cancelMutation.isPending}
                disabled={cancelMutation.isPending}
              >
                {content.status === 'scheduled' ? 'Cancel schedule' : 'Cancel publishing'}
              </Button>
            )}
            {(canEdit || content.status === 'scheduled') && (
              <Button
                size="sm"
                variant="danger"
                onClick={handleDelete}
                isLoading={deleteMutation.isPending}
                disabled={deleteMutation.isPending}
              >
                Delete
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
                  {format(content.createdAt)}
                </dd>
              </div>
              {content.scheduledAt && (
                <div>
                  <dt className="text-sm font-medium text-gray-500">Scheduled For</dt>
                  <dd className="mt-1 text-sm text-gray-900">
                    {format(content.scheduledAt)} ({zoneName})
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
              {!isEditing && canEdit && (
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
            
            {canEdit && (
              <div className="mb-6">
                <MediaUpload contentId={content.id} />
              </div>
            )}
            
            <MediaList contentId={content.id} editable={canEdit} />
          </div>

          {canEdit && <PostReadiness contentId={content.id} caption={content.caption} />}

          {/* Publication Status */}
          {content.status !== 'draft' && (
            <PublicationStatus contentId={content.id} />
          )}

          {/* Performance Insights */}
          {content.status !== 'draft' && (
            <OncePublished contentId={content.id}>
              <ContentInsights contentId={content.id} />
            </OncePublished>
          )}
        </div>
      </div>

      {/* Comments Section */}
      {content.status !== 'draft' && (
        <OncePublished contentId={content.id}>
          <div className="mt-6">
            <Comments contentId={content.id} />
          </div>
        </OncePublished>
      )}

      {/* Schedule Modal Placeholder */}
      {showScheduleModal && (
        <PublishModal
          contentId={contentId}
          onClose={() => setShowScheduleModal(false)}
          onSuccess={() => {
            setShowScheduleModal(false);
            queryClient.invalidateQueries({ queryKey: ['content', contentId] });
            queryClient.invalidateQueries({ queryKey: ['publications', contentId] });
          }}
        />
      )}
    </div>
  );
}
