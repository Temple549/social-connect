'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listContent } from '@/lib/api/content';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Comments } from '@/components/features/Comments';

// Comments pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function CommentsPage() {
  const [selectedContentId, setSelectedContentId] = useState<string | null>(null);

  const { data: content, isLoading, error, refetch } = useQuery({
    queryKey: ['content', 'published'],
    queryFn: () => listContent({ status: 'published', limit: 100 }),
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorMessage
        message={error instanceof Error ? error.message : 'Failed to load content'}
        onRetry={() => refetch()}
      />
    );
  }

  const publishedContent = content?.data ?? [];

  if (publishedContent.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-6">Comments</h1>
        <EmptyState
          title="No published content"
          description="Publish content to start receiving and managing comments"
        />
      </div>
    );
  }

  const selectedContent = selectedContentId
    ? publishedContent.find((item) => item.id === selectedContentId)
    : publishedContent[0];

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Comments</h1>

      {/* Content Selector */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Select content
        </label>
        <select
          value={selectedContent?.id || ''}
          onChange={(e) => setSelectedContentId(e.target.value)}
          className="w-full md:w-96 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        >
          {publishedContent.map((item) => (
            <option key={item.id} value={item.id}>
              {item.caption
                ? item.caption.substring(0, 60) + (item.caption.length > 60 ? '...' : '')
                : 'Untitled content'}
            </option>
          ))}
        </select>
      </div>

      {/* Comments Component */}
      {selectedContent && <Comments contentId={selectedContent.id} />}
    </div>
  );
}
