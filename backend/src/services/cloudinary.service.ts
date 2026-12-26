import type { UploadApiErrorResponse, UploadApiResponse } from 'cloudinary';
import cloudinary from '../config/cloudinary';
import { ExternalServiceError, ValidationError } from '../errors';

export interface UploadMediaBufferInput {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}

export interface UploadedMediaResult {
  secureUrl: string;
  publicId: string;
  resourceType: 'image' | 'video';
  format: string;
  size: number;
}

export async function deleteMediaAsset(
  publicId: string,
  resourceType: 'image' | 'video'
): Promise<void> {
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
  });

  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new ExternalServiceError(`Cloudinary cleanup failed: ${result.result}`);
  }
}

function getResourceType(mimeType: string): 'image' | 'video' {
  if (mimeType.startsWith('image/')) {
    return 'image';
  }

  if (mimeType.startsWith('video/')) {
    return 'video';
  }

  throw new ValidationError('Only image and video files can be uploaded to Cloudinary.');
}

export function uploadMediaBuffer(input: UploadMediaBufferInput): Promise<UploadedMediaResult> {
  const resourceType = getResourceType(input.mimeType);

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: resourceType,
        folder: 'social-connect/media',
        use_filename: true,
        filename_override: input.fileName,
      },
      (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
        if (error) {
          reject(new Error(`Cloudinary upload failed: ${error.message}`));
          return;
        }

        if (!result) {
          reject(new Error('Cloudinary upload returned no result.'));
          return;
        }

        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          resourceType,
          format: result.format,
          size: result.bytes,
        });
      }
    );

    uploadStream.end(input.buffer);
  });
}
