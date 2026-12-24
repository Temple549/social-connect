import mongoose, { Schema, Types } from 'mongoose';

export interface IRefreshToken {
  user: Types.ObjectId;
  /** Shared by every token descended from one sign-in, so a sign-in can be revoked as a unit. */
  family: string;
  /** SHA-256 of the token. The token itself is never stored. */
  tokenHash: string;
  expiresAt: Date;
  rotatedAt?: Date;
  revokedAt?: Date;
}

const refreshTokenSchema = new Schema<IRefreshToken>({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  family: {
    type: String,
    required: true,
    index: true,
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
  rotatedAt: {
    type: Date,
  },
  revokedAt: {
    type: Date,
  },
}, { timestamps: true });

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshToken = mongoose.model<IRefreshToken>('RefreshToken', refreshTokenSchema);
