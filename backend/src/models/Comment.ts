import mongoose, { Schema, Types } from 'mongoose';

export interface IComment {
  workspace: Types.ObjectId;
  content: Types.ObjectId;
  publication: Types.ObjectId;
  socialAccount: Types.ObjectId;
  platform: 'facebook' | 'instagram';
  platformCommentId: string;
  parentComment?: Types.ObjectId;
  authorPlatformId?: string;
  authorName?: string;
  message: string;
  status: 'active' | 'deleted';
  canReply: boolean;
  repliedAt?: Date;
  /** When the comment was posted on the platform. */
  postedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<IComment>({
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
  publication: {
    type: Schema.Types.ObjectId,
    ref: 'Publication',
    required: [true, 'Publication is required'],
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
  platformCommentId: {
    type: String,
    required: [true, 'Platform comment ID is required'],
    trim: true,
  },
  parentComment: {
    type: Schema.Types.ObjectId,
    ref: 'Comment',
  },
  authorPlatformId: {
    type: String,
    trim: true,
  },
  authorName: {
    type: String,
    trim: true,
  },
  message: {
    type: String,
    // Empty for a sticker or photo without text, which Mongoose's "required" would refuse
    default: '',
    trim: true,
  },
  status: {
    type: String,
    enum: ['active', 'deleted'],
    default: 'active',
  },
  canReply: {
    type: Boolean,
    default: false,
  },
  repliedAt: {
    type: Date,
  },
  postedAt: {
    type: Date,
  },
}, { timestamps: true });

commentSchema.index({ workspace: 1, platform: 1, platformCommentId: 1 }, { unique: true });
commentSchema.index({ workspace: 1, publication: 1, status: 1, postedAt: -1 });
commentSchema.index({ parentComment: 1 });

export const Comment = mongoose.model<IComment>('Comment', commentSchema);