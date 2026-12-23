import multer from 'multer';
import { ValidationError } from '../errors';

// Align with Instagram and Facebook image limits
// Instagram: 8MB for images, Facebook: similar
// Using 10MB as a reasonable max for both images and short videos
const MAX_MEDIA_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MEDIA_FILE_SIZE,
    files: 1, // Only one file per request
    fields: 10, // Limit form fields
    parts: 20, // Limit total parts
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MEDIA_TYPES.has(file.mimetype)) {
      callback(new ValidationError('Only supported image and video files are allowed.'));
      return;
    }

    callback(null, true);
  },
});

export const uploadSingleMedia = upload.single('file');
