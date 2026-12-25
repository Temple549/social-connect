'use client';

import clsx from 'clsx';
import Image from 'next/image';
import { useEffect, useId, useState, type DragEvent, type ReactNode } from 'react';

/** What browsers can open. Formats that cannot be published are converted by prepareImage. */
const OFFERED = 'image/jpeg,image/png,image/gif,image/webp,image/avif,image/bmp';

interface ImagePickerProps {
  /** Receives the file as it was chosen; see prepareImage. */
  onChoose: (file: File) => void;
  /** Why the last file could not be used. */
  problem?: string;
  label?: string;
}

/** A button that opens the device's pictures. A picture can also be dropped on it. */
export function ImagePicker({ onChoose, problem, label = 'Add image' }: ImagePickerProps) {
  const id = useId();
  const [tooMany, setTooMany] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const choose = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setTooMany(files.length > 1);
    if (files.length === 1) onChoose(files[0]);
  };

  const message = tooMany ? 'Please choose one image. A post can have only one.' : problem;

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
            // So that the same picture can be chosen again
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
          Or drop a picture here. JPEG works on Facebook and Instagram; PNG and GIF on Facebook only. Other pictures become a
          JPEG.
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

/** The picture that was chosen, before it is on the server. */
export function ChosenImage({ file, children }: { file: File; children?: ReactNode }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [file]);

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      {url && (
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

export function UploadProgress({ percent }: { percent: number }) {
  return (
    <div className="space-y-2">
      <p className="flex justify-between text-sm text-gray-700">
        <span>Uploading the image…</span>
        <span aria-hidden>{percent}%</span>
      </p>
      <div
        role="progressbar"
        aria-label="Uploading the image"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full rounded-full bg-gray-200"
      >
        <div className="h-2 rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
