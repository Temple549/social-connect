import multer from 'multer';

const MAX_MEDIA_FILE_SIZE = 100 * 1024 * 1024;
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
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MEDIA_TYPES.has(file.mimetype)) {
      callback(new Error('Only supported image and video files are allowed.'));
      return;
    }

    callback(null, true);
  },
});

export const uploadSingleMedia = upload.single('file');
