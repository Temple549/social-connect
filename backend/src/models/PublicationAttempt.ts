import mongoose, { Schema, Types } from 'mongoose';

export const attemptOutcomes = [
  'running',
  'published',
  'retry',
  'failed',
  'unknown',
  'abandoned',
] as const;
export type AttemptOutcome = (typeof attemptOutcomes)[number];

/** One try at publishing. Kept as a record; decisions are made from Publication. */
export interface IPublicationAttempt {
  workspace: Types.ObjectId;
  publication: Types.ObjectId;
  operationId: string;
  number: number;
  leaseOwner: string;
  outcome: AttemptOutcome;
  startedAt: Date;
  submittedAt?: Date;
  finishedAt?: Date;
  errorCode?: string;
  httpStatus?: number;
  providerCode?: number;
  platformPostId?: string;
}

const publicationAttemptSchema = new Schema<IPublicationAttempt>({
  workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  publication: { type: Schema.Types.ObjectId, ref: 'Publication', required: true },
  operationId: { type: String, required: true },
  number: { type: Number, required: true },
  leaseOwner: { type: String, required: true },
  outcome: { type: String, enum: attemptOutcomes, required: true },
  startedAt: { type: Date, required: true },
  submittedAt: { type: Date },
  finishedAt: { type: Date },
  errorCode: { type: String },
  httpStatus: { type: Number },
  providerCode: { type: Number },
  platformPostId: { type: String },
});

publicationAttemptSchema.index({ operationId: 1, number: 1 }, { unique: true });
publicationAttemptSchema.index({ workspace: 1, publication: 1, startedAt: -1 });

export const PublicationAttempt = mongoose.model<IPublicationAttempt>(
  'PublicationAttempt',
  publicationAttemptSchema
);
