import type { Media } from '@/types/api';
import { getToken } from '../auth/session';
import { buildUrl, endpoints, readResponse, request, sendSignedIn } from './client';
import { uploadVideo, type VideoUploadOptions } from './video';

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
/** The formats that can be published today: all three on Facebook, only JPEG on Instagram. */
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/gif'];

export const isVideoFile = ({ type }: Pick<File, 'type'>): boolean => type.startsWith('video/');

export interface MediaUploadError {
  field?: string;
  message: string;
}

export function validateMediaFile(file: File): MediaUploadError | null {
  if (!UPLOAD_TYPES.includes(file.type)) {
    return { field: 'file', message: 'This file type cannot be published. Please choose a JPEG, PNG or GIF image.' };
  }

  if (file.size > MAX_FILE_SIZE) {
    return {
      field: 'file',
      message: `File size exceeds ${MAX_FILE_SIZE / 1024 / 1024}MB limit`,
    };
  }

  return null;
}

/** For pictures. Videos take another way; see uploadVideo. */
export async function uploadMedia(
  contentId: string,
  file: File,
  onProgress?: (progress: number) => void
): Promise<Media> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  // Validate file before upload
  const validationError = validateMediaFile(file);
  if (validationError) {
    throw new Error(validationError.message);
  }

  const formData = new FormData();
  formData.append('file', file);

  // XMLHttpRequest reports progress; fetch does not
  const send = (token: string) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
      });
      xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }));
      xhr.addEventListener('error', () => reject(new Error('Network error during upload')));
      xhr.addEventListener('abort', () => reject(new Error('Upload cancelled')));
      xhr.open('POST', buildUrl(endpoints.uploadMedia, { params: { id: contentId } }));
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.send(formData);
    });

  const { status, text } = await sendSignedIn(token, send);
  return readResponse(endpoints.uploadMedia, status, text, true).data;
}

/** Names a running upload, so that a post is not published before its picture or video has arrived. */
export const uploadKey = (contentId: string) => ['upload', contentId];

/**
 * Give a post its picture or video. With `again`, look first whether it already has one: when an
 * answer is lost on the way, it may have arrived, and a second one could not be published.
 */
export async function addMedia(
  contentId: string,
  file: File,
  { again, ...options }: { again: boolean } & VideoUploadOptions
): Promise<void> {
  if (again && (await listMedia(contentId)).length > 0) return;
  if (isVideoFile(file)) await uploadVideo(contentId, file, options);
  else await uploadMedia(contentId, file, options.onProgress);
}

export async function listMedia(contentId: string): Promise<Media[]> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return (await request(endpoints.listMedia, { token, params: { id: contentId } })).data;
}

export async function deleteMedia(
  contentId: string,
  mediaId: string
): Promise<void> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  await request(endpoints.deleteMedia, { token, params: { contentId, mediaId } });
}

/** Add or replace the JPEG that Instagram gets instead of the original. */
export async function saveInstagramCopy(contentId: string, mediaId: string, file: File): Promise<Media> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  const form = new FormData();
  form.append('file', file);
  return (await request(endpoints.saveInstagramCopy, { token, params: { contentId, mediaId }, form })).data;
}

export async function removeInstagramCopy(contentId: string, mediaId: string): Promise<Media> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return (await request(endpoints.removeInstagramCopy, { token, params: { contentId, mediaId } })).data;
}
