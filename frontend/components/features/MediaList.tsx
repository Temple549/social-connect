'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listMedia, deleteMedia } from '@/lib/api/media';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Button } from '@/components/ui/Button';
import { useState } from 'react';
import Image from 'next/image';

interface MediaListProps {
  contentId: string;
}

export function MediaList({ contentId }: MediaListProps) {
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
    },
  });

  const handleDelete = (mediaId: string) => {
    if (confirm('Are you sure you want to delete this media?')) {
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
        title="No media uploaded"
        description="Upload images or videos to include with your content"
      />
    );
  }

  return (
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
            <video
              src={item.url}
              className="w-full aspect-square object-cover"
              controls
            />
          )}
          
          <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-40 transition-all flex items-center justify-center opacity-0 group-hover:opacity-100">
            <Button
              variant="danger"
              size="sm"
              onClick={() => handleDelete(item.id)}
              disabled={deletingId === item.id}
              isLoading={deletingId === item.id}
            >
              Delete
            </Button>
          </div>

          <div className="p-2 bg-white">
            <p className="text-xs text-gray-600 truncate">{item.fileName}</p>
            <p className="text-xs text-gray-400">
              {(item.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
