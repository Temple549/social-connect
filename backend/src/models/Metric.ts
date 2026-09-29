import mongoose, { Schema, Types } from 'mongoose';

export interface IMetric {
  workspace: Types.ObjectId;
  content: Types.ObjectId;
  publication: Types.ObjectId;
  socialAccount: Types.ObjectId;
  platform: 'facebook' | 'instagram';
  name: string;
  value: number;
  period: string;
  measuredAt: Date;
  sourceMetric: string;
  createdAt: Date;
  updatedAt: Date;
}

const metricSchema = new Schema<IMetric>({
  workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  content: { type: Schema.Types.ObjectId, ref: 'Content', required: true },
  publication: { type: Schema.Types.ObjectId, ref: 'Publication', required: true },
  socialAccount: { type: Schema.Types.ObjectId, ref: 'SocialAccount', required: true },
  platform: { type: String, enum: ['facebook', 'instagram'], required: true },
  name: { type: String, required: true, trim: true },
  value: { type: Number, required: true },
  period: { type: String, required: true, trim: true },
  measuredAt: { type: Date, required: true },
  sourceMetric: { type: String, required: true, trim: true },
}, { timestamps: true });

metricSchema.index({ workspace: 1, publication: 1, name: 1, measuredAt: -1 }, { unique: true });
metricSchema.index({ workspace: 1, content: 1, platform: 1, measuredAt: -1 });

export const Metric = mongoose.model<IMetric>('Metric', metricSchema);