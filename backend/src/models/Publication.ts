import mongoose, {Schema, Types} from "mongoose";

export interface IPublication {
    workspace: Types.ObjectId;
    content: Types.ObjectId;
    socialAccount: Types.ObjectId;
     platform: 'facebook' | 'instagram';
     status: 'pending'| 'publishing' | 'published' | 'failed';
    attempts: number;
    lastAttemptAt?: Date;
    nextAttemptAt?: Date;
     platformPostId?: string;
     publishedAt?: Date;
     error?:{
         message?: string;
         code?: string;
     };
    }


    const publicationSchema = new Schema<IPublication>({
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
        socialAccount: {
            type: Schema.Types.ObjectId,
            ref: 'SocialAccount',
            required: [true, 'Social account is required'],
        },
        platform: {
            type: String,
            enum: ['facebook', 'instagram'],
            required: [true, 'Platform is required'],
        },
        status: {
            type: String,
            enum: ['pending', 'publishing', 'published', 'failed'],
            default: 'pending'
        },
        attempts: {
            type: Number,
            min: 0,
            default: 0,
        },
        lastAttemptAt: {
            type: Date,
        },
        nextAttemptAt: {
            type: Date,
        },
        platformPostId: {
            type: String,
            trim: true,
        },
        publishedAt: {
            type: Date,
        },
        error: {
            message: {
                type: String,
                trim: true,
            },
            code: {
                type: String,
                trim: true,
            }
        },
        
    },
    { timestamps: true }
);


publicationSchema.index({ workspace: 1 });
publicationSchema.index({ content: 1 });

publicationSchema.index({ workspace: 1, status:1 });
publicationSchema.index({ workspace: 1, status: 1, nextAttemptAt: 1 });
publicationSchema.index({ workspace: 1, content: 1, platform: 1 }, { unique: true });

export const Publication = mongoose.model<IPublication>('Publication', publicationSchema);
