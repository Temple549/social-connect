'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { removeInstagramCopy } from '@/lib/api/media';
import { canHaveInstagramCopy } from '@/lib/contracts';
import type { Media } from '@/types/api';
import { InstagramFit } from './InstagramFit';

interface InstagramCopyProps {
  contentId: string;
  media: Media;
  /** Whether Instagram refuses the image as it is now. */
  needed: boolean;
}

/** Offers to fit an image that Instagram refuses, and to change or remove the copy that was made. */
export function InstagramCopy({ contentId, media, needed }: InstagramCopyProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => removeInstagramCopy(contentId, media.id),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['media', contentId] });
      queryClient.invalidateQueries({ queryKey: ['content', contentId] });
    },
  });
  const copy = media.instagram;
  if (!canHaveInstagramCopy(media) || (!needed && !copy)) return null;

  return (
    <div className="mt-2">
      {copy && (
        <p className="mb-2 text-sm text-gray-600">
          Uses a fitted copy, {copy.width} × {copy.height}.
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" variant={copy ? 'secondary' : 'primary'} onClick={() => setOpen(true)}>
          {copy ? 'Change' : 'Fit for Instagram'}
        </Button>
        {copy && (
          <Button size="sm" variant="secondary" onClick={() => remove.mutate()} isLoading={remove.isPending} disabled={remove.isPending}>
            Remove copy
          </Button>
        )}
      </div>
      {remove.error && <p role="alert" className="mt-2 text-sm text-red-700">{remove.error.message}</p>}
      {open && <InstagramFit contentId={contentId} media={media} onClose={() => setOpen(false)} />}
    </div>
  );
}
