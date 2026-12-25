'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ChosenImage, ImagePicker, UploadProgress } from '@/components/features/ImagePicker';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { createContent, updateContent } from '@/lib/api/content';
import { addImage } from '@/lib/api/media';
import { prepareImage } from '@/lib/image/prepare';

// Content pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function NewContentPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [caption, setCaption] = useState('');
  const image = useMutation({ mutationFn: prepareImage });
  const file = image.data?.file;
  const [percent, setPercent] = useState<number | null>(null);
  /** The post as the server has it. Set when its text was saved but its image was not. */
  const [saved, setSaved] = useState<{ id: string; caption: string } | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const text = caption.trim();
      const again = saved !== null;
      let id = saved?.id;
      if (!id) {
        ({ id } = await createContent({ caption: text || undefined }));
      } else if (saved!.caption !== text) {
        await updateContent(id, { caption: text });
      }
      // From here on, trying again must not create a second post
      setSaved({ id, caption: text });
      if (file) {
        setPercent(0);
        await addImage(id, file, { again, onProgress: setPercent });
      }
      return id;
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ['content'] });
      queryClient.invalidateQueries({ queryKey: ['media', id] });
      router.push(`/dashboard/content/${id}`);
    },
    onSettled: () => setPercent(null),
  });

  const isEmpty = !caption.trim() && !file;
  // Saving while a picture is being prepared would leave it out
  const canSave = !isEmpty && !image.isPending;
  // Also while the next page is loading, so that nothing is sent twice
  const isBusy = save.isPending || save.isSuccess;

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Create Content</h1>
        <p className="mt-1 text-sm text-gray-600">
          Add an image and write a caption. On the next page you check the post, then publish or schedule it.
        </p>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave && !isBusy) save.mutate();
        }}
        className="space-y-6"
      >
        <fieldset disabled={isBusy} className="min-w-0 space-y-6">
          <div>
            <p className="mb-2 block text-sm font-medium text-gray-700">Image</p>
            {file ? (
              <ChosenImage file={file}>
                {image.data?.isConverted && (
                  <p className="w-full text-sm text-gray-700">
                    This picture was changed to a JPEG, so that it can be published.
                  </p>
                )}
                <Button type="button" variant="secondary" size="sm" onClick={() => image.reset()}>
                  Remove image
                </Button>
              </ChosenImage>
            ) : (
              <ImagePicker onChoose={(chosen) => image.mutate(chosen)} problem={image.error?.message} />
            )}
            <p role="status" className="text-sm text-gray-600">
              {image.isPending && 'Preparing the image…'}
            </p>
          </div>

          <div>
            <label htmlFor="caption" className="mb-2 block text-sm font-medium text-gray-700">
              Caption
            </label>
            <textarea
              id="caption"
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              rows={6}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Write your caption here..."
            />
          </div>
        </fieldset>

        {percent !== null && <UploadProgress percent={percent} />}
        {save.error && (
          <div role="alert">
            <ErrorMessage
              title={saved ? 'Your text is saved, but the image was not uploaded' : 'The post was not saved'}
              message={save.error.message}
              action={
                saved ? (
                  <Link
                    href={`/dashboard/content/${saved.id}`}
                    className="text-sm font-medium text-red-800 underline hover:text-red-900"
                  >
                    Continue without the image
                  </Link>
                ) : undefined
              }
            />
          </div>
        )}

        <div>
          <div className="flex gap-3">
            <Button type="submit" isLoading={isBusy} disabled={isBusy || !canSave}>
              {save.error ? 'Try again' : 'Save and continue'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => router.back()} disabled={isBusy}>
              Cancel
            </Button>
          </div>
          {isEmpty && <p className="mt-2 text-sm text-gray-600">Add an image or write a caption to continue.</p>}
        </div>
      </form>
    </div>
  );
}
