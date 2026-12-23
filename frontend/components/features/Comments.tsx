'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getComments, replyToComment } from '@/lib/api/comments';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pager } from '@/components/ui/Pager';
import { format } from 'date-fns';

interface CommentsProps {
  contentId: string;
}

type Platform = 'facebook' | 'instagram';

export function Comments({ contentId }: CommentsProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('facebook');
  const [page, setPage] = useState(1);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const token = getToken();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['comments', contentId, selectedPlatform, page],
    queryFn: () => getComments(contentId, { platform: selectedPlatform, page }, token!),
    enabled: !!token,
  });

  const comments = data?.data;

  const replyMutation = useMutation({
    mutationFn: ({ commentId, message }: { commentId: string; message: string }) =>
      replyToComment(contentId, commentId, message, token!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comments', contentId, selectedPlatform] });
      setReplyingTo(null);
      setReplyMessage('');
      setReplyError(null);
    },
    onError: (error: Error) => {
      setReplyError(error.message || 'Failed to post reply');
    },
  });

  const handleReply = (commentId: string) => {
    if (!replyMessage.trim()) {
      setReplyError('Reply message cannot be empty');
      return;
    }

    setReplyError(null);
    replyMutation.mutate({ commentId, message: replyMessage.trim() });
  };

  const handleCancelReply = () => {
    setReplyingTo(null);
    setReplyMessage('');
    setReplyError(null);
  };

  const platformConfig = {
    facebook: {
      name: 'Facebook',
      icon: '📘',
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
      borderColor: 'border-blue-500',
    },
    instagram: {
      name: 'Instagram',
      icon: '📷',
      color: 'text-pink-600',
      bgColor: 'bg-pink-50',
      borderColor: 'border-pink-500',
    },
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
      <div className="p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Comments</h3>

        {/* Platform Tabs */}
        <div className="flex gap-2 mb-6 border-b border-gray-200">
          {(['facebook', 'instagram'] as Platform[]).map((platform) => {
            const config = platformConfig[platform];
            const isActive = selectedPlatform === platform;

            return (
              <button
                key={platform}
                onClick={() => {
                  setSelectedPlatform(platform);
                  setPage(1);
                }}
                className={`flex items-center gap-2 px-4 py-2 font-medium text-sm transition-colors border-b-2 -mb-px ${
                  isActive
                    ? `${config.color} ${config.borderColor}`
                    : 'text-gray-500 border-transparent hover:text-gray-700'
                }`}
              >
                <span className="text-lg">{config.icon}</span>
                {config.name}
              </button>
            );
          })}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex justify-center py-8">
            <LoadingSpinner />
          </div>
        )}

        {/* Error State */}
        {error && (
          <ErrorMessage
            message={error instanceof Error ? error.message : 'Failed to load comments'}
            onRetry={() => refetch()}
          />
        )}

        {/* Empty State */}
        {!isLoading && !error && (!comments || comments.length === 0) && (
          <EmptyState
            title="No comments yet"
            description={`No ${platformConfig[selectedPlatform].name} comments on this content.`}
          />
        )}

        {/* Comments List */}
        {!isLoading && !error && comments && comments.length > 0 && (
          <div className="space-y-4">
            {comments.map((comment) => (
              <div key={comment.id} className="border border-gray-200 rounded-lg p-4">
                {/* Comment Header */}
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="font-medium text-gray-900">
                      {comment.authorName ?? 'Name not shared'}
                    </p>
                    {comment.postedAt && (
                      <p className="text-xs text-gray-500">
                        {format(new Date(comment.postedAt), 'MMM d, yyyy h:mm a')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Comment Message */}
                <p className="text-gray-900 text-sm mb-3 whitespace-pre-wrap">{comment.message}</p>

                {/* Reply Button */}
                {comment.canReply && replyingTo !== comment.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setReplyingTo(comment.id)}
                  >
                    Reply
                  </Button>
                )}

                {/* Reply Form */}
                {replyingTo === comment.id && (
                  <div className="mt-3 space-y-2">
                    <textarea
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                      placeholder="Write a reply..."
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                    />
                    {replyError && (
                      <p className="text-sm text-red-600">{replyError}</p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleReply(comment.id)}
                        isLoading={replyMutation.isPending}
                        disabled={replyMutation.isPending}
                      >
                        Post Reply
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleCancelReply}
                        disabled={replyMutation.isPending}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {data && <Pager pagination={data.pagination} onPageChange={setPage} />}
          </div>
        )}
      </div>
    </div>
  );
}
