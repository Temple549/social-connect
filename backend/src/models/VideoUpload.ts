import mongoose, { Schema, Types } from 'mongoose';

/**
 * A video on its way from a browser to Cloudinary. It says which post the file is for, so that
 * nobody has to believe the browser, and lets files that never became part of a post be removed.
 */
export interface IVideoUpload {
  workspace: Types.ObjectId;
  content: Types.ObjectId;
  user: Types.ObjectId;
  publicId: string;
  fileName: string;
  mimeType: string;
  /** Afterwards it cannot be finished any more, and the file is removed. */
  expiresAt: Date;
  /** What it became. Asking a second time gives the same answer. */
  media?: Types.ObjectId;
}

const videoUploadSchema = new Schema<IVideoUpload>(
  {
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    content: { type: Schema.Types.ObjectId, ref: 'Content', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    publicId: { type: String, required: true, unique: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    media: { type: Schema.Types.ObjectId, ref: 'Media' },
  },
  { timestamps: true }
);

// Not removed by MongoDB itself: the file at Cloudinary has to go first
videoUploadSchema.index({ expiresAt: 1 });

export const VideoUpload = mongoose.model<IVideoUpload>('VideoUpload', videoUploadSchema);
