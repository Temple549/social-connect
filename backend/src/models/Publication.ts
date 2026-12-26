import mongoose, { Schema, Types } from 'mongoose';
import { platformSchema, publicationStatusSchema, type Platform, type PublicationStatus } from '../contracts';

export interface IPublication {
  workspace: Types.ObjectId;
  content: Types.ObjectId;
  socialAccount: Types.ObjectId;
  /** Meta's ID of that account. It survives disconnecting and reconnecting. */
  platformAccountId?: string;
  platform: Platform;
  /** Facebook only: the video is sent as a Reel. Belongs to one operation, like the account. */
  asReel?: boolean;
  status: PublicationStatus;

  /**
   * Identifies one request to publish. It stays the same through every retry and
   * check, and changes only when the user schedules the post again.
   */
  operationId?: string;
  /** When the next attempt may start. */
  dueAt?: Date;
  attempts: number;
  lastAttemptAt?: Date;
  /** Set only while an automatic retry is planned. */
  nextAttemptAt?: Date;

  /** The worker run that owns this publication. A new value for every claim. */
  leaseOwner?: string;
  /** While publishing: when others may take over. Without an owner: when to check the outcome. */
  leaseExpiresAt?: Date;

  /** Saved just before the call that makes the post public. Unset means nothing was sent. */
  submittedAt?: Date;
  /** The text that was sent, used to recognise the post later. */
  submittedText?: string;
  /**
   * What the platform is preparing and can be asked about: Instagram's container, or on Facebook
   * the ID of a video that was accepted, or of a Reel, which has one before it is published.
   */
  providerContainerId?: string;
  reconcileAttempts?: number;

  platformPostId?: string;
  /** Instagram only; a Facebook link follows from the post ID. */
  permalink?: string;
  publishedAt?: Date;
  /**
   * When the present result was reached: published, failed or needs review. Unlike `publishedAt`,
   * it is never earlier than the moment the app knew. Notifications are read from it.
   */
  settledAt?: Date;
  /** When comments and insights are read next; see engagement-sync.service.ts. */
  nextSyncAt?: Date;
  error?: { message?: string; code?: string };
}

const publicationSchema = new Schema<IPublication>(
  {
    workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: [true, 'Workspace is required'] },
    content: { type: Schema.Types.ObjectId, ref: 'Content', required: [true, 'Content is required'] },
    socialAccount: {
      type: Schema.Types.ObjectId,
      ref: 'SocialAccount',
      required: [true, 'Social account is required'],
    },
    platformAccountId: { type: String },
    platform: { type: String, enum: platformSchema.options, required: [true, 'Platform is required'] },
    asReel: { type: Boolean },
    status: { type: String, enum: publicationStatusSchema.options, default: 'pending' },
    operationId: { type: String },
    dueAt: { type: Date },
    attempts: { type: Number, min: 0, default: 0 },
    lastAttemptAt: { type: Date },
    nextAttemptAt: { type: Date },
    leaseOwner: { type: String },
    leaseExpiresAt: { type: Date },
    submittedAt: { type: Date },
    submittedText: { type: String },
    providerContainerId: { type: String },
    reconcileAttempts: { type: Number },
    platformPostId: { type: String, trim: true },
    permalink: { type: String },
    publishedAt: { type: Date },
    settledAt: { type: Date },
    nextSyncAt: { type: Date },
    error: {
      message: { type: String, trim: true },
      code: { type: String, trim: true },
    },
  },
  { timestamps: true }
);

publicationSchema.index({ workspace: 1 });
publicationSchema.index({ content: 1 });
publicationSchema.index({ workspace: 1, status: 1 });
// The calendar reads one month of one workspace.
publicationSchema.index({ workspace: 1, dueAt: 1 });
// Notifications read the latest results of one workspace.
publicationSchema.index({ workspace: 1, status: 1, settledAt: -1 });
// The home page reads the latest posts of one workspace.
publicationSchema.index({ workspace: 1, status: 1, publishedAt: -1 });
publicationSchema.index({ workspace: 1, content: 1, platform: 1 }, { unique: true });
// Recovery looks across workspaces for due work and for expired leases.
publicationSchema.index({ status: 1, dueAt: 1 });
publicationSchema.index({ status: 1, leaseExpiresAt: 1 });
publicationSchema.index({ platform: 1, platformPostId: 1 });
publicationSchema.index({ status: 1, nextSyncAt: 1 });

export const Publication = mongoose.model<IPublication>('Publication', publicationSchema);
