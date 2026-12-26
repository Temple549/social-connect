import mongoose, { Schema, Types } from 'mongoose';

export interface ISocialAccount {
    workspace: Types.ObjectId;
    platform: 'instagram' | 'facebook';
    platformAccountId: string;
    accountName: string;
    pageId: string;
    encryptedAccessToken: string;
    tokenExpiresAt?: Date;
    dataAccessExpiresAt?: Date;
    lastCheckedAt?: Date;
    /** Permissions that cover this account. Absent on accounts saved before R2. */
    grantedPermissions?: string[];
    /** The person's tasks on the Page. */
    pageTasks?: string[];
    status: 'connected' | 'disconnected' | 'expired' | 'error';
    /** Since when it does not work. Unset while it does. */
    problemSince?: Date;
    /** When Meta is asked again whether it still works; see account-check.service. */
    nextCheckAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const socialAccountSchema = new Schema<ISocialAccount>(
    {
    workspace: {
        type: Schema.Types.ObjectId,
        ref: 'Workspace',
        required: [true, 'Workspace is required'],
    },
    platform: {
        type: String,
        enum: ['instagram', 'facebook'],
        required: [true, 'Platform is required'],
        trim:true,
    },
    platformAccountId: {
        type: String,
        required: [true, 'Platform account ID is required'],
        trim:true,
    },
    accountName: {
        type: String,
        required: [true, 'Account name is required'],
        trim: true,
    },
    pageId: {
        type: String,
        required: [true, 'Page ID is required'],
        trim: true,
    },
    encryptedAccessToken: {
        type: String,
        required: [true, 'Encrypted access token is required'],
        select: false,
    },
    tokenExpiresAt: {
        type: Date,
    },
    dataAccessExpiresAt: {
        type: Date,
    },
    lastCheckedAt: {
        type: Date,
    },
    grantedPermissions: {
        type: [String],
        default: undefined,
    },
    pageTasks: {
        type: [String],
        default: undefined,
    },
    status: {
        type: String,
        enum: ['connected', 'disconnected', 'expired', 'error'],
        default: 'connected',
    },
    problemSince: {
        type: Date,
    },
    nextCheckAt: {
        type: Date,
    },
}, { timestamps: true });


// Compound index — speeds up queries filtering by workspace and platform together
socialAccountSchema.index({ workspace: 1, platform: 1, platformAccountId: 1 }, { unique: true });
socialAccountSchema.index({ status: 1, nextCheckAt: 1 });

export const SocialAccount = mongoose.model<ISocialAccount>('SocialAccount', socialAccountSchema);