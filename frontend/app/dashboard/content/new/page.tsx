'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { createContent } from '@/lib/api/content';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

// Content pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function NewContentPage() {
  const router = useRouter();
  const [caption, setCaption] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: createContent,
    onSuccess: (data) => {
      router.push(`/dashboard/content/${data.id}`);
    },
    onError: (error: Error) => {
      setServerError(error.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    createMutation.mutate({ caption: caption.trim() || undefined });
  };

  const handleCancel = () => {
    router.back();
  };

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Create Content</h1>
        <p className="mt-1 text-sm text-gray-600">
          Start by writing a caption. You can add media and schedule publishing later.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {serverError && (
          <ErrorMessage
            message={serverError}
            onRetry={() => setServerError(null)}
          />
        )}

        <div>
          <label
            htmlFor="caption"
            className="block text-sm font-medium text-gray-700 mb-2"
          >
            Caption
          </label>
          <textarea
            id="caption"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={6}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Write your caption here..."
          />
          <p className="mt-1 text-sm text-gray-500">
            Optional: You can create a draft without a caption
          </p>
        </div>

        <div className="flex gap-3">
          <Button
            type="submit"
            isLoading={createMutation.isPending}
            disabled={createMutation.isPending}
          >
            Create Draft
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={handleCancel}
            disabled={createMutation.isPending}
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
