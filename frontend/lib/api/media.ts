import { apiRequest } from './client';
import { getToken } from '../auth/session';
import { Media } from '@/types/api';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const ALLOWED_TYPES = [...ALLOWED_IMAGE_TYPES, ...ALLOWED_VIDEO_TYPES];

export interface MediaUploadError {
  field?: string;
  message: string;
}

export function validateMediaFile(file: File): MediaUploadError | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return {
      field: 'file',
      message: 'File type not supported. Please upload JPEG, PNG, WebP, GIF, MP4, WebM, or QuickTime files.',
    };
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
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);
          resolve(data);
        } catch (error) {
          reject(new Error('Invalid response from server'));
        }
      } else {
        try {
          const errorData = JSON.parse(xhr.responseText);
          reject(
            new Error(
              errorData.message || `Upload failed with status ${xhr.status}`
            )
          );
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      }
    });

    xhr.addEventListener('error', () => {
      reject(new Error('Network error during upload'));
    });

    xhr.addEventListener('abort', () => {
      reject(new Error('Upload cancelled'));
    });

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';
    xhr.open('POST', `${apiUrl}/content/${contentId}/media`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.send(formData);
  });
}

export async function listMedia(contentId: string): Promise<Media[]> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  return apiRequest<Media[]>(`/content/${contentId}/media`, {
    method: 'GET',
    token,
  });
}

export async function deleteMedia(
  contentId: string,
  mediaId: string
): Promise<void> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');

  await apiRequest(`/content/${contentId}/media/${mediaId}`, {
    method: 'DELETE',
    token,
  });
}
