'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getToken } from '@/lib/auth/session';
import { getComments, replyToComment } from '@/lib/api/comments';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pager } from '@/components/ui/Pager';
import { usePublishedPlatforms } from '@/lib/hooks/usePublishedPlatforms';
import { commentsAnchor, PLATFORM_NAMES, PLATFORMS } from '@/lib/platforms';
import { useTimeZone } from '@/lib/hooks/useTimeZone';
import { PlatformTabs } from './PlatformTabs';

interface CommentsProps {
  contentId: string;
}

function CommentText({ message }: { message: string }) {
  return message ? (
    <p className="mb-3 whitespace-pre-wrap break-words text-sm text-gray-900">{message}</p>
  ) : (
    <p className="mb-3 text-sm italic text-gray-500">Sticker, photo or other comment without text</p>
  );
}

export function Comments({ contentId }: CommentsProps) {
  const { format } = useTimeZone();
  const publications = usePublishedPlatforms(contentId);
  const selectedPlatform = publications.selected;
  const section = useRef<HTMLElement>(null);
  const hasArrived = useRef(false);
  const [page, setPage] = useState(1);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const token = getToken();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['comments', contentId, selectedPlatform, page],
    queryFn: () => getComments(contentId, { platform: selectedPlatform!, page }, token!),
    enabled: !!token && !!selectedPlatform,
  });

  const comments = data?.data;

  const replyMutation = useMutation({
    mutationFn: ({ commentId, message }: { commentId: string; message: string }) =>
      replyToComment(contentId, commentId, message, token!),
    onSuccess: () => {
      setReplyingTo(null);
      setReplyMessage('');
      setReplyError(null);
    },
    onError: (error: Error) => {
      setReplyError(error.message || 'Failed to post reply');
    },
    // Also after an error: Meta may have posted the reply without confirming it
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['comments', contentId] }),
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

  // A link can lead straight to the comments of one platform. They are at the end of a long page,
  // so go there once they are loaded and nothing above them moves any more.
  const { select } = publications;
  const isReady = !!data || !!error;
  useEffect(() => {
    const wanted = PLATFORMS.find((platform) => window.location.hash === `#${commentsAnchor(platform)}`);
    if (wanted) select(wanted);
  }, [select]);
  useEffect(() => {
    const isWanted = selectedPlatform && window.location.hash === `#${commentsAnchor(selectedPlatform)}`;
    if (!isReady || !isWanted || hasArrived.current) return;
    hasArrived.current = true;
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
  }, [isReady, selectedPlatform]);

  if (publications.isLoading) {
    return (
      <div className="flex justify-center py-8">
        <LoadingSpinner />
      </div>
    );
  }
  if (publications.error) {
    return <ErrorMessage message={publications.error.message} onRetry={() => publications.refetch()} />;
  }
  if (!selectedPlatform) {
    return <EmptyState title="Not published yet" description="Comments appear here once the post is public." />;
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Comments"
      className="rounded-lg border border-gray-200 bg-white shadow-sm focus:outline-none"
    >
      <div className="p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Comments</h3>

        <PlatformTabs
          platforms={publications.platforms}
          selected={selectedPlatform}
          onSelect={(platform) => {
            publications.select(platform);
            setPage(1);
            handleCancelReply();
          }}
        />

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
            description={`No ${PLATFORM_NAMES[selectedPlatform]} comments on this content.`}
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
                        {format(comment.postedAt)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Comment Message */}
                <CommentText message={comment.message} />

                {comment.replies.length > 0 && (
                  <ul className="mb-3 space-y-2 border-l-2 border-gray-200 pl-4">
                    {comment.replies.map((reply) => (
                      <li key={reply.id}>
                        <p className="text-xs text-gray-500">
                          <span className="font-medium text-gray-900">{reply.authorName ?? 'Name not shared'}</span>
                          {reply.postedAt && ` · ${format(reply.postedAt, 'shortDateTime')}`}
                        </p>
                        <CommentText message={reply.message} />
                      </li>
                    ))}
                  </ul>
                )}

                {/* Reply Button */}
                {comment.canReply && replyingTo !== comment.id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      handleCancelReply();
                      setReplyingTo(comment.id);
                    }}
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
    </section>
  );
}
