import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { finishVideoUpload, startVideoUpload } from '../api';
import { ApiError } from '../client';
import type { Media, VideoUpload } from '../contracts';
import { toFormPart } from './file';
import type { Video } from './prepare';

const MB = 1024 * 1024;
const HOUR_MS = 3_600_000;

/** Cloudinary asks for more than 5 MB. A broken connection costs at most one part. */
const PART_BYTES = 6 * MB;
const PART_TIMEOUT_MS = 5 * 60_000;
/** Waits before trying a part again. After the last one the person is asked. */
const WAITS_MS = [1_000, 2_000, 5_000, 10_000, 20_000];
const AWAKE_TAG = 'video-upload';

/** An upload that was broken off goes on where it stopped, as long as the app is open. */
interface Progress {
  contentId: string;
  upload: VideoUpload;
  sent: number;
}
const started = new WeakMap<Video, Progress>();

/** Cloudinary accepts a signature for an hour, and everything ends an hour after that. */
const canGoOn = ({ upload }: Progress) => Date.now() < Date.parse(upload.expiresAt) - HOUR_MS;

export class UploadStoppedError extends Error {
  constructor() {
    super('The upload was stopped. Try again to go on where it was.');
    this.name = 'UploadStoppedError';
  }
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new UploadStoppedError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop);
  });

/** Send one part. Resolves to the HTTP status, or 0 if there was no answer. */
async function sendPart(
  video: Video,
  { upload, sent }: Progress,
  end: number,
  onProgress: (bytes: number) => void,
  signal: AbortSignal
): Promise<number> {
  const bytes = await video.bytes.read(sent, end);
  const part = await toFormPart(bytes, video.name, video.mimeType);
  try {
    if (signal.aborted) throw new UploadStoppedError();
    return await new Promise<number>((resolve, reject) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
      form.append('file', part.value, video.name);

      const xhr = new XMLHttpRequest();
      const stop = () => xhr.abort();
      const settle = (act: () => void) => () => {
        signal.removeEventListener('abort', stop);
        act();
      };
      xhr.upload.onprogress = ({ loaded }) => onProgress(Math.min(sent + loaded, end));
      xhr.onload = settle(() => resolve(xhr.status));
      xhr.onerror = settle(() => resolve(0));
      xhr.ontimeout = settle(() => resolve(0));
      xhr.onabort = settle(() => reject(new UploadStoppedError()));
      xhr.open('POST', upload.url);
      xhr.timeout = PART_TIMEOUT_MS;
      // The parts of one file are recognised by this ID.
      xhr.setRequestHeader('X-Unique-Upload-Id', upload.uploadId);
      xhr.setRequestHeader('Content-Range', `bytes ${sent}-${end - 1}/${video.size}`);
      signal.addEventListener('abort', stop);
      xhr.send(form);
    });
  } finally {
    part.discard();
  }
}

const isPassing = (status: number) =>
  status === 0 || status === 408 || status === 420 || status === 429 || status >= 500;

async function send(
  contentId: string,
  video: Video,
  onProgress: (fraction: number) => void,
  signal: AbortSignal
): Promise<Media> {
  let progress = started.get(video);
  if (!progress || progress.contentId !== contentId || !canGoOn(progress)) {
    const { name: fileName, mimeType, size } = video;
    progress = { contentId, upload: await startVideoUpload(contentId, { fileName, mimeType, size }), sent: 0 };
    started.set(video, progress);
  }
  const report = (bytes: number) => onProgress(bytes / video.size);
  report(progress.sent);

  while (progress.sent < video.size) {
    if (signal.aborted) throw new UploadStoppedError();
    const end = Math.min(progress.sent + PART_BYTES, video.size);
    let status = await sendPart(video, progress, end, report, signal);
    for (const ms of WAITS_MS) {
      if (!isPassing(status)) break;
      report(progress.sent);
      await wait(ms, signal);
      status = await sendPart(video, progress, end, report, signal);
    }
    if (isPassing(status)) {
      throw new Error('The connection was lost. What has arrived is kept: try again to go on.');
    }
    if (status >= 400) {
      started.delete(video);
      throw new Error('The video was refused while uploading. Please try again.');
    }
    progress.sent = end;
    report(end);
  }

  try {
    const media = await finishVideoUpload(contentId, progress.upload.uploadId);
    started.delete(video);
    return media;
  } catch (error) {
    // Only a clear no ends it. After anything else, trying again asks once more.
    const { status } = error instanceof ApiError ? error : { status: 0 };
    if (status >= 400 && status < 500 && status !== 401 && status !== 429) started.delete(video);
    throw error;
  }
}

/**
 * Send a video straight to Cloudinary, in parts, and let the server check it and add it to the
 * post. Called again with the same video it goes on where it stopped.
 */
export async function uploadVideo(
  contentId: string,
  video: Video,
  { onProgress, signal }: { onProgress: (fraction: number) => void; signal: AbortSignal }
): Promise<Media> {
  // A phone that falls asleep would break off the upload.
  await activateKeepAwakeAsync(AWAKE_TAG).catch(() => {});
  try {
    return await send(contentId, video, onProgress, signal);
  } finally {
    deactivateKeepAwake(AWAKE_TAG).catch(() => {});
  }
}
