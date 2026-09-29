import mongoose, { Schema, Types } from 'mongoose';

export interface IAdCampaignMetric {
  workspace: Types.ObjectId;
  campaign: Types.ObjectId;
  adAccountId: string;
  campaignId: string;
  dateStart: Date;
  dateStop: Date;
  impressions?: number;
  clicks?: number;
  spend?: number;
  reach?: number;
  source: string;
  createdAt: Date;
  updatedAt: Date;
}

const adCampaignMetricSchema = new Schema<IAdCampaignMetric>({
  workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  campaign: { type: Schema.Types.ObjectId, ref: 'AdCampaign', required: true },
  adAccountId: { type: String, required: true, trim: true },
  campaignId: { type: String, required: true, trim: true },
  dateStart: { type: Date, required: true },
  dateStop: { type: Date, required: true },
  impressions: { type: Number, min: 0 },
  clicks: { type: Number, min: 0 },
  spend: { type: Number, min: 0 },
  reach: { type: Number, min: 0 },
  source: { type: String, required: true, trim: true },
}, { timestamps: true });

adCampaignMetricSchema.index({ workspace: 1, campaign: 1, dateStart: 1, dateStop: 1 }, { unique: true });
adCampaignMetricSchema.index({ workspace: 1, campaignId: 1, dateStop: -1 });

export const AdCampaignMetric = mongoose.model<IAdCampaignMetric>('AdCampaignMetric', adCampaignMetricSchema);