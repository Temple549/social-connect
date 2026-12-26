'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { addMedia, isVideoFile, listMedia, uploadKey } from '@/lib/api/media';
import { prepareFile } from '@/lib/media/prepare';
import { ChosenFile, MediaPicker, UploadProgress } from './MediaPicker';

/** Adds the picture or video of an existing post. It uploads as soon as it is chosen, so it cannot be forgotten. */
export function MediaUpload({ contentId }: { contentId: string }) {
  const queryClient = useQueryClient();
  const [percent, setPercent] = useState(0);
  /** The file as it is sent. Trying again with the same one goes on where a video stopped. */
  const [ready, setReady] = useState<File | null>(null);
  const stop = useRef<AbortController | null>(null);
  const media = useQuery({ queryKey: ['media', contentId], queryFn: () => listMedia(contentId) });

  const upload = useMutation({
    mutationKey: uploadKey(contentId),
    mutationFn: async ({ file, again }: { file: File; again: boolean }) => {
      setPercent(0);
      stop.current = new AbortController();
      let prepared = again ? ready : null;
      if (!prepared) {
        setReady(null);
        prepared = (await prepareFile(file)).file;
        setReady(prepared);
      }
      return addMedia(contentId, prepared, { again, onProgress: setPercent, signal: stop.current.signal });
    },
    // Waiting for it means that the file is in its place when the progress goes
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
        <ChosenFile file={ready ?? file} />
        {ready ? (
          <UploadProgress file={ready} percent={percent} onStop={() => stop.current?.abort()} />
        ) : (
          <p role="status" className="text-sm text-gray-600">Preparing the file…</p>
        )}
      </div>
    );
  }
  if (upload.error && file) {
    return (
      <div role="alert">
        <ErrorMessage
          title={`The ${isVideoFile(ready ?? file) ? 'video' : 'image'} was not uploaded`}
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
  // A post has one picture or video. The button returns when it is removed
  if (!media.data || media.data.length > 0) return null;
  return <MediaPicker onChoose={(chosen) => upload.mutate({ file: chosen, again: false })} />;
}
