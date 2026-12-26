import mongoose, { Schema, Types } from 'mongoose';

export interface IMetaOAuthConnectionPage {
  pageId: string;
  pageName: string;
  tasks?: string[];
  instagramAccount?: {
    id: string;
    username?: string;
    name?: string;
  };
}

export interface IMetaOAuthConnection {
  user: Types.ObjectId;
  workspace: Types.ObjectId;
  encryptedUserAccessToken: string;
  /** When the user token ends. The pending connection itself ends at expiresAt. */
  tokenExpiresAt?: Date;
  pages: IMetaOAuthConnectionPage[];
  expiresAt: Date;
}

const metaOAuthConnectionPageSchema = new Schema<IMetaOAuthConnectionPage>({
  pageId: { type: String, required: true },
  pageName: { type: String, required: true },
  tasks: [{ type: String }],
  instagramAccount: {
    id: { type: String },
    username: { type: String },
    name: { type: String },
  },
}, { _id: false });

const metaOAuthConnectionSchema = new Schema<IMetaOAuthConnection>({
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
  encryptedUserAccessToken: {
    type: String,
    required: true,
    select: false,
  },
  tokenExpiresAt: {
    type: Date,
  },
  pages: {
    type: [metaOAuthConnectionPageSchema],
    required: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
}, { timestamps: true });

metaOAuthConnectionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
metaOAuthConnectionSchema.index({ user: 1, workspace: 1, expiresAt: 1 });

export const MetaOAuthConnection = mongoose.model<IMetaOAuthConnection>(
  'MetaOAuthConnection',
  metaOAuthConnectionSchema
);
