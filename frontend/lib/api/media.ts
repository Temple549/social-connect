import type { Media } from '@/types/api';
import { getToken } from '../auth/session';
import { buildUrl, endpoints, readResponse, request } from './client';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
/** The formats that can be published today: all three on Facebook, only JPEG on Instagram. */
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/gif'];

export interface MediaUploadError {
  field?: string;
  message: string;
}

export function validateMediaFile(file: File): MediaUploadError | null {
  if (file.type.startsWith('video/')) {
    return { field: 'file', message: 'Videos cannot be published yet. Please choose an image.' };
  }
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

  // Use XMLHttpRequest for upload progress tracking
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) {
        const progress = Math.round((e.loaded / e.total) * 100);
        onProgress(progress);
      }
    });

    xhr.addEventListener('load', () => {
      try {
        resolve(readResponse(endpoints.uploadMedia, xhr.status, xhr.responseText, true).data);
      } catch (error) {
        reject(error);
      }
    });

    xhr.addEventListener('error', () => {
      reject(new Error('Network error during upload'));
    });

    xhr.addEventListener('abort', () => {
      reject(new Error('Upload cancelled'));
    });

    xhr.open('POST', buildUrl(endpoints.uploadMedia, { params: { id: contentId } }));
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.send(formData);
  });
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
