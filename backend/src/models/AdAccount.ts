import mongoose, { Schema, Types } from 'mongoose';

export interface IAdAccount {
  workspace: Types.ObjectId;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
  encryptedAccessToken: string;
  tokenExpiresAt?: Date;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: Date;
  updatedAt: Date;
}

const adAccountSchema = new Schema<IAdAccount>(
  {
    workspace: {
      type: Schema.Types.ObjectId,
      ref: 'Workspace',
      required: [true, 'Workspace is required'],
    },
    platform: {
      type: String,
      enum: ['meta'],
      required: [true, 'Platform is required'],
      default: 'meta',
    },
    adAccountId: {
      type: String,
      required: [true, 'Ad account ID is required'],
      trim: true,
    },
    accountName: {
      type: String,
      required: [true, 'Account name is required'],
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
    status: {
      type: String,
      enum: ['connected', 'disconnected', 'expired', 'error'],
      default: 'connected',
    },
  },
  { timestamps: true }
);

// Unique constraint: one ad account per workspace
adAccountSchema.index({ workspace: 1, platform: 1, adAccountId: 1 }, { unique: true });

export const AdAccount = mongoose.model<IAdAccount>('AdAccount', adAccountSchema);
