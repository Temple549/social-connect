'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { addImage, listMedia, uploadKey } from '@/lib/api/media';
import { prepareImage } from '@/lib/image/prepare';
import { ChosenImage, ImagePicker, UploadProgress } from './ImagePicker';

/** Adds the image of an existing post. It uploads as soon as it is chosen, so it cannot be forgotten. */
export function MediaUpload({ contentId }: { contentId: string }) {
  const queryClient = useQueryClient();
  const [percent, setPercent] = useState(0);
  const media = useQuery({ queryKey: ['media', contentId], queryFn: () => listMedia(contentId) });

  const upload = useMutation({
    mutationKey: uploadKey(contentId),
    mutationFn: async ({ file, again }: { file: File; again: boolean }) => {
      setPercent(0);
      const ready = await prepareImage(file);
      return addImage(contentId, ready.file, { again, onProgress: setPercent });
    },
    // Waiting for it means that the picture is in its place when the progress goes
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['media', contentId] }),
        queryClient.invalidateQueries({ queryKey: ['content', contentId] }),
      ]),
  });
  const file = upload.variables?.file;

  if (upload.isPending && file) {
    return (
      <div className="space-y-3">
        <ChosenImage file={file} />
        <UploadProgress percent={percent} />
      </div>
    );
  }
  if (upload.error && file) {
    return (
      <div role="alert">
        <ErrorMessage
          title="The image was not uploaded"
          message={upload.error.message}
          onRetry={() => upload.mutate({ file, again: true })}
          action={
            <Button type="button" variant="secondary" size="sm" className="ml-3" onClick={() => upload.reset()}>
              Choose another
            </Button>
          }
        />
      </div>
    );
  }
  // A post has one image. The button returns when it is removed
  if (!media.data || media.data.length > 0) return null;
  return <ImagePicker onChoose={(chosen) => upload.mutate({ file: chosen, again: false })} />;
}
