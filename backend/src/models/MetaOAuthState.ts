import mongoose, { Schema, Types } from 'mongoose';

export interface IMetaOAuthState {
  user: Types.ObjectId;
  workspace: Types.ObjectId;
  stateHash: string;
  expiresAt: Date;
  usedAt?: Date;
}

const metaOAuthStateSchema = new Schema<IMetaOAuthState>({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  workspace: {
    type: Schema.Types.ObjectId,
    ref: 'Workspace',
    required: true,
  },
  stateHash: {
    type: String,
    required: true,
    unique: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
  usedAt: {
    type: Date,
  },
}, { timestamps: true });

metaOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
metaOAuthStateSchema.index({ stateHash: 1, usedAt: 1 });

export const MetaOAuthState = mongoose.model<IMetaOAuthState>(
  'MetaOAuthState',
  metaOAuthStateSchema
);
