'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { saveInstagramCopy } from '@/lib/api/media';
import { FitChoice, FitShape, planFit, shapesFor, suggestedChoice } from '@/lib/image/instagram-fit';
import { drawFit, loadPicture, toJpeg } from '@/lib/image/picture';
import type { Media } from '@/types/api';

const SHAPES: Record<FitShape, string> = {
  original: 'Keep its shape',
  upright: 'Upright (4:5)',
  square: 'Square (1:1)',
  wide: 'Wide (1.91:1)',
};

interface InstagramFitProps {
  contentId: string;
  media: Media;
  onClose: () => void;
}

/** A window that makes a JPEG copy of an image for Instagram. The original is not touched. */
export function InstagramFit({ contentId, media, onClose }: InstagramFitProps) {
  const queryClient = useQueryClient();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [chosen, setChosen] = useState<FitChoice | null>(null);

  const { data: picture, error: loadError, refetch } = useQuery({
    queryKey: ['picture', media.url],
    queryFn: () => loadPicture(media.url),
    retry: false,
    staleTime: Infinity,
    gcTime: 0, // A decoded photo takes much memory
  });
  const size = picture && { width: picture.naturalWidth, height: picture.naturalHeight };
  const choice = chosen ?? (size && suggestedChoice(size));
  const plan = size && choice && planFit(size, choice);
  const change = (changes: Partial<FitChoice>) => choice && setChosen({ ...choice, ...changes });

  const save = useMutation({
    // The canvas on screen is what is sent, so the result cannot differ from what was shown
    mutationFn: async () => saveInstagramCopy(contentId, media.id, await toJpeg(canvas.current!)),
    onSuccess: (saved) => {
      queryClient.setQueryData<Media[]>(['media', contentId], (list) =>
        list?.map((item) => (item.id === saved.id ? saved : item))
      );
      onClose();
    },
    // The post may have been scheduled in another window
    onError: () => queryClient.invalidateQueries({ queryKey: ['content', contentId] }),
  });

  const [drawError, setDrawError] = useState<string | null>(null);
  const drawing = plan && JSON.stringify(plan);
  useEffect(() => {
    if (!picture || !drawing || !canvas.current) return;
    try {
      drawFit(canvas.current, picture, JSON.parse(drawing));
      setDrawError(null);
    } catch (error) {
      setDrawError(error instanceof Error ? error.message : 'The image could not be prepared.');
    }
  }, [picture, drawing]);

  const canBeCut = size && choice && planFit(size, { ...choice, mode: 'crop' }).slides !== null;
  const lost = plan ? Math.round(plan.lost * 100) : 0;
  const summary =
    choice?.mode === 'whole' && canBeCut
      ? 'The whole picture is shown, with white beside it.'
      : lost > 0
        ? `${lost}% of the picture is cut off.`
        : 'Nothing is cut off.';

  return (
    <Modal isOpen onClose={() => !save.isPending && onClose()} title="Fit for Instagram" maxWidth="lg">
      <p className="mb-4 text-sm text-gray-600">
        Instagram gets this copy. Your original stays as it is, and Facebook uses it.
      </p>

      {loadError && (
        <ErrorMessage message="The image could not be opened in this browser." onRetry={() => refetch()} />
      )}
      {!picture && !loadError && (
        <div role="status" className="flex items-center justify-center gap-3 py-12 text-sm text-gray-600">
          <LoadingSpinner /> Preparing the image…
        </div>
      )}

      {size && choice && plan && (
        <div className="space-y-4">
          <canvas
            ref={canvas}
            role="img"
            aria-label={`Instagram copy, ${SHAPES[choice.shape]}`}
            className="mx-auto block max-h-80 max-w-full border border-gray-200"
          />
          <p role="status" className="text-center text-sm text-gray-600">{summary}</p>

          {plan.slides && (
            <label className="block text-sm font-medium text-gray-700">
              {plan.slides === 'vertical' ? 'Move up or down' : 'Move left or right'}
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(choice.position * 100)}
                onChange={(event) => change({ position: Number(event.target.value) / 100 })}
                className="mt-2 w-full"
              />
            </label>
          )}

          <Options
            legend="Shape"
            value={choice.shape}
            options={shapesFor(size).map((shape) => [shape, SHAPES[shape]])}
            onChange={(shape) => change({ shape })}
          />
          {canBeCut && (
            <Options
              legend="Picture"
              value={choice.mode}
              options={[
                ['crop', 'Crop to fill'],
                ['whole', 'Show the whole picture'],
              ]}
              onChange={(mode) => change({ mode })}
            />
          )}
        </div>
      )}

      {(drawError || save.error) && (
        <p role="alert" className="mt-4 text-sm text-red-700">{drawError ?? save.error?.message}</p>
      )}
      <div className="mt-6 flex gap-3">
        <Button variant="secondary" onClick={onClose} disabled={save.isPending} className="flex-1">
          Cancel
        </Button>
        <Button
          onClick={() => save.mutate()}
          disabled={!plan || !!drawError || save.isPending}
          isLoading={save.isPending}
          className="flex-1"
        >
          Save copy
        </Button>
      </div>
    </Modal>
  );
}

function Options<T extends string>(props: {
  legend: string;
  value: T;
  options: Array<[value: T, label: string]>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-gray-700">{props.legend}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {props.options.map(([value, label]) => (
          <label key={value} className="flex cursor-pointer items-center gap-2 text-sm text-gray-900">
            <input
              type="radio"
              name={`instagram-${props.legend}`}
              checked={value === props.value}
              onChange={() => props.onChange(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
