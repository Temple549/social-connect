import mongoose, { Schema, Types } from 'mongoose';

export interface IAdCampaign {
  workspace: Types.ObjectId;
  adAccountId: string;
  campaignId: string;
  name: string;
  status: string;
  objective?: string;
  startTime?: Date;
  endTime?: Date;
  lastSyncedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const adCampaignSchema = new Schema<IAdCampaign>({
  workspace: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
  adAccountId: { type: String, required: true, trim: true },
  campaignId: { type: String, required: true, trim: true },
  name: { type: String, required: true, trim: true },
  status: { type: String, required: true, trim: true },
  objective: { type: String, trim: true },
  startTime: { type: Date },
  endTime: { type: Date },
  lastSyncedAt: { type: Date },
}, { timestamps: true });

adCampaignSchema.index({ workspace: 1, adAccountId: 1, campaignId: 1 }, { unique: true });
adCampaignSchema.index({ workspace: 1, status: 1, updatedAt: -1 });

export const AdCampaign = mongoose.model<IAdCampaign>('AdCampaign', adCampaignSchema);