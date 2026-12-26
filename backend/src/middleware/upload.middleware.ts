import multer from 'multer';
import { ValidationError } from '../errors';

// Align with Instagram and Facebook image limits
// Instagram: 8MB for images, Facebook: similar
// Videos do not come here: browsers send them straight to Cloudinary
const MAX_MEDIA_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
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
      callback(new ValidationError('Only supported image files are allowed.'));
      return;
    }

    callback(null, true);
  },
});

export const uploadSingleMedia = upload.single('file');
