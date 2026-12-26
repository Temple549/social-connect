'use client';

import clsx from 'clsx';
import Image from 'next/image';
import { useEffect, useId, useState, type DragEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { isVideoFile } from '@/lib/api/media';

/** What can be made ready to publish; see prepareFile. */
const OFFERED = 'image/jpeg,image/png,image/gif,image/webp,image/avif,image/bmp,video/mp4,video/quicktime,.mp4,.mov';

interface MediaPickerProps {
  /** Receives the file as it was chosen; see prepareFile. */
  onChoose: (file: File) => void;
  /** Why the last file could not be used. */
  problem?: string;
  label?: string;
}

/** A button that opens the device's pictures and videos. A file can also be dropped on it. */
export function MediaPicker({ onChoose, problem, label = 'Add image or video' }: MediaPickerProps) {
  const id = useId();
  const [tooMany, setTooMany] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const choose = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setTooMany(files.length > 1);
    if (files.length === 1) onChoose(files[0]);
  };

  const message = tooMany ? 'Please choose one file. A post can have only one.' : problem;

  return (
    <div>
      <div
        onDragOver={(event: DragEvent) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          setIsOver(false);
          choose(event.dataTransfer.files);
        }}
        className={clsx(
          'flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center',
          isOver ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50'
        )}
      >
        {/* The input stays in reach of the keyboard and screen readers; the label is its visible button */}
        <input
          id={id}
          type="file"
          accept={OFFERED}
          onChange={(event) => {
            choose(event.target.files);
            // So that the same file can be chosen again
            event.target.value = '';
          }}
          aria-describedby={`${id}-hint`}
          className="peer sr-only"
        />
        <label
          htmlFor={id}
          className="inline-flex cursor-pointer items-center rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2"
        >
          {label}
        </label>
        <p id={`${id}-hint`} className="text-xs text-gray-600">
          Or drop a file here. JPEG works on Facebook and Instagram; PNG and GIF on Facebook only. Other pictures become a
          JPEG. Videos: MP4 or MOV, up to 100 MB.
        </p>
      </div>
      {message && (
        <p role="alert" className="mt-2 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}

/**
 * A video to watch before publishing. Not every browser can show every video, which says nothing
 * about Facebook and Instagram.
 */
export function VideoView({ src, label, className }: { src: string; label: string; className?: string }) {
  const [cannotShow, setCannotShow] = useState(false);
  if (cannotShow) {
    return (
      <p className="p-4 text-center text-sm text-gray-600">
        This browser cannot show this video. It can be published all the same.
      </p>
    );
  }
  return (
    <video
      src={src}
      aria-label={label}
      controls
      playsInline
      preload="metadata"
      onError={() => setCannotShow(true)}
      className={className}
    />
  );
}

/** The picture or video that was chosen, before it is on the server. */
export function ChosenFile({ file, children }: { file: File; children?: ReactNode }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [file]);

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      {url && isVideoFile(file) && (
        <VideoView src={url} label="The chosen video" className="mx-auto max-h-80 max-w-full rounded" />
      )}
      {url && !isVideoFile(file) && (
        <Image
          src={url}
          alt="The chosen image"
          width={800}
          height={600}
          unoptimized
          className="mx-auto max-h-80 w-auto rounded object-contain"
        />
      )}
      <p className="mt-3 truncate text-sm font-medium text-gray-900">{file.name}</p>
      <p className="text-xs text-gray-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
      {children && <div className="mt-3 flex flex-wrap gap-3">{children}</div>}
    </div>
  );
}

interface UploadProgressProps {
  file: File;
  percent: number;
  /** For videos, which can take long. */
  onStop?: () => void;
}

export function UploadProgress({ file, percent, onStop }: UploadProgressProps) {
  const isVideo = isVideoFile(file);
  const text = `Uploading the ${isVideo ? 'video' : 'image'}`;

  // Closing the page would end the upload
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  return (
    <div className="space-y-2">
      <p className="flex justify-between text-sm text-gray-700">
        <span>{isVideo && percent === 100 ? 'Checking the video…' : `${text}…`}</span>
        <span aria-hidden>{percent}%</span>
      </p>
      <div
        role="progressbar"
        aria-label={text}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full rounded-full bg-gray-200"
      >
        <div className="h-2 rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${percent}%` }} />
      </div>
      {isVideo && percent < 100 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-600">Keep this page open. After a break it goes on where it stopped.</p>
          {onStop && (
            <Button type="button" variant="secondary" size="sm" onClick={onStop}>
              Stop
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
