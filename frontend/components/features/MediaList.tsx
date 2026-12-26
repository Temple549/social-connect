'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listMedia, deleteMedia } from '@/lib/api/media';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { useState } from 'react';
import Image from 'next/image';
import { clockLength } from '@/lib/contracts';
import { VideoView } from './MediaPicker';

interface MediaListProps {
  contentId: string;
  /** Whether files can be removed. Not once the post is scheduled or published. */
  editable: boolean;
}

export function MediaList({ contentId, editable }: MediaListProps) {
  const queryClient = useQueryClient();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: media, isLoading, error, refetch } = useQuery({
    queryKey: ['media', contentId],
    queryFn: () => listMedia(contentId),
  });

  const deleteMutation = useMutation({
    mutationFn: (mediaId: string) => deleteMedia(contentId, mediaId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['media', contentId] });
      setDeletingId(null);
    },
    onError: () => {
      setDeletingId(null);
      // Usually the post was scheduled meanwhile; show its real state
      queryClient.invalidateQueries({ queryKey: ['content', contentId] });
    },
  });

  const handleDelete = (mediaId: string) => {
    if (confirm('Remove this file from the post?')) {
      setDeletingId(mediaId);
      deleteMutation.mutate(mediaId);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorMessage
        message={error instanceof Error ? error.message : 'Failed to load media'}
        onRetry={() => refetch()}
      />
    );
  }

  if (!media || media.length === 0) {
    return (
      <EmptyState
        title="No image or video"
        description={editable ? 'Instagram needs one. On Facebook it is optional.' : 'This post has text only.'}
      />
    );
  }

  return (
    <>
      {deleteMutation.error && (
        <p role="alert" className="mb-3 text-sm text-red-700">{deleteMutation.error.message}</p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {media.map((item) => (
          <div
            key={item.id}
            className="relative group border rounded-lg overflow-hidden bg-gray-50"
          >
            {item.type === 'image' ? (
              <div className="relative aspect-square">
                <Image
                  src={item.url}
                  alt={item.fileName}
                  fill
                  unoptimized
                  className="object-cover"
                  sizes="(max-width: 768px) 50vw, 33vw"
                />
              </div>
            ) : (
              <VideoView src={item.url} label={item.fileName} className="aspect-square w-full bg-black object-contain" />
            )}
            
            <div className="flex items-center justify-between gap-2 p-2 bg-white">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">{item.fileName}</p>
                <p className="text-xs text-gray-500">
                  {(item.size / 1024 / 1024).toFixed(2)} MB
                  {item.width && item.height ? ` · ${item.width} × ${item.height}` : ''}
                  {item.video ? ` · ${clockLength(item.video.duration)}` : ''}
                </p>
              </div>
              {editable && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleDelete(item.id)}
                  disabled={deletingId === item.id}
                  isLoading={deletingId === item.id}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
