'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { listContent } from '@/lib/api/content';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pager } from '@/components/ui/Pager';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { format } from 'date-fns';

// Content pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function ContentListPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['content', 'list', page],
    queryFn: () => listContent({ page }),
    placeholderData: keepPreviousData,
  });
  const content = data?.data;

  const handleCreate = () => {
    router.push('/dashboard/content/new');
  };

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

  if (!content || content.length === 0) {
    return (
      <EmptyState
        title="No content yet"
        description="Create your first piece of content to get started"
        action={
          <Button onClick={handleCreate}>
            Create Content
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
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Content</h1>
        <Button onClick={handleCreate}>Create Content</Button>
      </div>

      <div className="bg-white shadow overflow-hidden sm:rounded-lg">
        <ul className="divide-y divide-gray-200">
          {content.map((item) => (
            <li
              key={item.id}
              className="hover:bg-gray-50 cursor-pointer"
              onClick={() => router.push(`/dashboard/content/${item.id}`)}
            >
              <div className="px-4 py-4 sm:px-6">
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {item.caption || <em className="text-gray-400">No caption</em>}
                    </p>
                    <div className="mt-2 flex items-center text-sm text-gray-500">
                      <span>
                        Created {format(new Date(item.createdAt), 'MMM d, yyyy')}
                      </span>
                      {item.scheduledAt && (
                        <>
                          <span className="mx-2">•</span>
                          <span>
                            Scheduled for {format(new Date(item.scheduledAt), 'MMM d, yyyy h:mm a')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="ml-4 flex-shrink-0">
                    {getStatusBadge(item.status)}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {data && <Pager pagination={data.pagination} onPageChange={setPage} />}
    </div>
  );
}
