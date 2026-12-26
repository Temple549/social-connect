import type { VideoUpload } from '@/lib/contracts';
import type { Media } from '@/types/api';
import { getToken } from '../auth/session';
import { APIError, endpoints, request } from './client';

const MB = 1024 * 1024;
const HOUR = 3_600_000;

/** Changed by tests only. */
export const uploadSettings = {
  /** Cloudinary asks for more than 5 MB. A broken connection costs at most one part. */
  partBytes: 6 * MB,
  /** Waits before trying a part again. After the last one the user is asked. */
  waitsMs: [1_000, 2_000, 5_000, 10_000, 20_000],
};

/** An upload that was broken off goes on where it stopped, as long as the page is open. */
interface Progress {
  contentId: string;
  upload: VideoUpload;
  sent: number;
}
const started = new WeakMap<File, Progress>();

/** Cloudinary accepts a signature for an hour, and everything ends an hour after that. */
const canGoOn = ({ upload }: Progress) => Date.now() < Date.parse(upload.expiresAt) - HOUR;

export class UploadStoppedError extends Error {
  constructor() {
    super('The upload was stopped. It can go on where it was.');
    this.name = 'UploadStoppedError';
  }
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new UploadStoppedError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });

/** Send one part. Resolves to the HTTP status, or 0 if there was no answer. */
function sendPart(
  file: File,
  { upload, sent }: Progress,
  end: number,
  onProgress: (bytes: number) => void,
  signal?: AbortSignal
): Promise<number> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
    form.append('file', file.slice(sent, end), file.name);

    // XMLHttpRequest reports progress; fetch does not
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    const settle = (act: () => void) => {
      signal?.removeEventListener('abort', stop);
      act();
    };
    xhr.upload.addEventListener('progress', ({ loaded }) => onProgress(Math.min(sent + loaded, end)));
    xhr.addEventListener('load', () => settle(() => resolve(xhr.status)));
    xhr.addEventListener('error', () => settle(() => resolve(0)));
    xhr.addEventListener('abort', () => settle(() => reject(new UploadStoppedError())));
    xhr.open('POST', upload.url);
    // The parts of one file are recognised by this ID
    xhr.setRequestHeader('X-Unique-Upload-Id', upload.uploadId);
    xhr.setRequestHeader('Content-Range', `bytes ${sent}-${end - 1}/${file.size}`);
    signal?.addEventListener('abort', stop, { once: true });
    xhr.send(form);
  });
}

const isPassing = (status: number) => status === 0 || status === 408 || status === 420 || status === 429 || status >= 500;

export interface VideoUploadOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * Send a video straight to Cloudinary, in parts, and let the server check it and add it to the
 * post. Called again with the same file it goes on where it stopped.
 */
export async function uploadVideo(
  contentId: string,
  file: File,
  { onProgress, signal }: VideoUploadOptions = {}
): Promise<Media> {
  const token = getToken() ?? undefined;
  let progress = started.get(file);
  if (!progress || progress.contentId !== contentId || !canGoOn(progress)) {
    const { data: upload } = await request(endpoints.startVideoUpload, {
      token,
      params: { id: contentId },
      body: { fileName: file.name, mimeType: file.type as 'video/mp4', size: file.size },
    });
    progress = { contentId, upload, sent: 0 };
    started.set(file, progress);
  }
  const report = (bytes: number) => onProgress?.(Math.floor((bytes / file.size) * 100));
  report(progress.sent);

  while (progress.sent < file.size) {
    if (signal?.aborted) throw new UploadStoppedError();
    const end = Math.min(progress.sent + uploadSettings.partBytes, file.size);
    let status = await sendPart(file, progress, end, report, signal);
    for (const ms of uploadSettings.waitsMs) {
      if (!isPassing(status)) break;
      report(progress.sent);
      await wait(ms, signal);
      status = await sendPart(file, progress, end, report, signal);
    }
    if (isPassing(status)) {
      throw new Error('The connection was lost while uploading. What has arrived is kept: try again to go on.');
    }
    if (status >= 400) {
      started.delete(file);
      throw new Error('The video was refused while uploading. Please try again, or export it as an MP4 first.');
    }
    progress.sent = end;
    report(end);
  }

  try {
    const { data } = await request(endpoints.finishVideoUpload, {
      token,
      params: { id: contentId, uploadId: progress.upload.uploadId },
    });
    started.delete(file);
    return data;
  } catch (error) {
    // Only a clear no ends it. After anything else, trying again asks once more
    if (error instanceof APIError && error.status < 500 && error.status !== 429) started.delete(file);
    throw error;
  }
}
