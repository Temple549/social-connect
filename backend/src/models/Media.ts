import mongoose, {Schema, Types} from "mongoose";
import type { VideoFacts } from '../contracts';

export interface IInstagramCopy {
    url: string;
    publicId: string;
    width: number;
    height: number;
    size: number;
}

export interface IMedia {
    workspace: Types.ObjectId;
    content: Types.ObjectId;
    uploadedBy: Types.ObjectId;
    type: 'image' | 'video';
    url: string;
    publicId: string;
    fileName: string;
    mimeType: string;
    size: number; // size in bytes
    /** As people see the image, with any rotation applied. Absent if unknown. */
    width?: number;
    height?: number;
    /** What was read from a video itself. Absent for images. */
    video?: VideoFacts;
    /** A JPEG copy that fits Instagram. Facebook uses the original. */
    instagram?: IInstagramCopy;
    createdAt: Date;
    updatedAt: Date;
}

const mediaSchema = new Schema<IMedia>({
    workspace: {
        type: Schema.Types.ObjectId,
        ref: 'Workspace',
        required: [true, 'Workspace is required'],
    },
    content: {
        type: Schema.Types.ObjectId,
        ref: 'Content',
        required: [true, 'Content is required'],
    },
    uploadedBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Uploaded by is required'],
    },
    type: {
        type: String,
        enum: ['image', 'video'],
        required: [true, 'Media type is required'],
    },
    url: {
        type: String,
        required: [true, 'URL is required'],
    },
    publicId: {
        type: String,
        required: [true, 'Public ID is required'],
    },
    fileName: {
        type: String,
        required: [true, 'File name is required'],
    },
    mimeType: {
        type: String,
        required: [true, 'MIME type is required'],
    },
    size: {
        type: Number,
        required: [true, 'Size is required'],
    },
    width: {
        type: Number,
    },
    height: {
        type: Number,
    },
    video: {
        type: new Schema<VideoFacts>(
            {
                duration: { type: Number, required: true },
                videoCodec: { type: String, required: true },
                audioCodec: { type: String, default: null },
                frameRate: { type: Number, default: null },
            },
            { _id: false }
        ),
    },
    instagram: {
        type: new Schema<IInstagramCopy>(
            {
                url: { type: String, required: true },
                publicId: { type: String, required: true },
                width: { type: Number, required: true },
                height: { type: Number, required: true },
                size: { type: Number, required: true },
            },
            { _id: false }
        ),
    },
}, { timestamps: true });


mediaSchema.index({ workspace: 1 });
mediaSchema.index({ content: 1 });

export const Media = mongoose.model<IMedia>('Media', mediaSchema);