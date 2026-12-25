import mongoose, { Schema, Types } from 'mongoose';

/** One login in one browser. The browser holds the secret; only its hash is stored. */
export interface ISession {
  user: Types.ObjectId;
  tokenHash: string;
  /** Identifies the password it was made with, so a new password ends it. See auth.service. */
  passwordMark: string;
  /** "Keep me signed in" was ticked. */
  isKept: boolean;
  /** The latest it can last, however much it is used. */
  endsAt: Date;
  /** When it ends unless it is used before. Never later than `endsAt`. */
  expiresAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    passwordMark: { type: String, required: true },
    isKept: { type: Boolean, required: true },
    endsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// To count and end the logins of one user
sessionSchema.index({ user: 1 });
// MongoDB removes ended sessions; whether one has ended is always checked as well
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model<ISession>('Session', sessionSchema);
