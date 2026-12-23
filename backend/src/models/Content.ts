import mongoose, {Schema, Types} from "mongoose";
import { contentStatusSchema, type ContentStatus } from '../contracts';

export interface IContent {
    _id: Types.ObjectId;
    workspace: Types.ObjectId;
    createdBy: Types.ObjectId; 
    caption?: string;
    /** Follows from the publications; only PublicationService and content.service set it. */
    status: ContentStatus;
    scheduledAt?: Date;
    createdAt: Date;
    updatedAt: Date;
   
}

const contentSchema = new Schema<IContent>({

    workspace: {
        type: Schema.Types.ObjectId,
        ref: 'Workspace',
        required: [true, 'Workspace is required'],
    },
    createdBy: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'Created by is required'],
    },
    caption: {
        type: String,
        trim: true,
    },
    status: {
        type: String,
        enum: contentStatusSchema.options,
        default: 'draft',
    },
    scheduledAt: {
        type: Date,
    },
}, { timestamps: true });

contentSchema.index({ workspace: 1 });

contentSchema.index({ workspace: 1, status: 1, scheduledAt: 1 }); 

export const Content = mongoose.model<IContent>('Content', contentSchema);