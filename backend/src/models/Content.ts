import mongoose, {Schema, Types} from "mongoose";

export interface IContent {
    _id: Types.ObjectId;
    workspace: Types.ObjectId;
    createdBy: Types.ObjectId; 
    caption?: string;
    status: "draft" | "scheduled" | "published";
    scheduledAt?: Date;
    processingAt?: Date;
    processingBy?: string;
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
        enum: ['draft', 'scheduled', 'published'],
        default: 'draft',
    },
    scheduledAt: {
        type: Date,
    },
    processingAt: {
        type: Date,
    },
    processingBy: {
        type: String,
        trim: true,
    },
}, { timestamps: true });

contentSchema.index({ workspace: 1 });

contentSchema.index({ workspace: 1, status: 1, scheduledAt: 1 }); 
contentSchema.index({ status: 1, scheduledAt: 1, processingAt: 1 });

export const Content = mongoose.model<IContent>('Content', contentSchema);