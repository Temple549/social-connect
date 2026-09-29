// User and Workspace types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: 'active' | 'suspended';
}

export interface Workspace {
  id: string;
  name: string;
  status: 'active' | 'suspended';
}

export interface AuthResult {
  accessToken: string;
  user: User;
  workspace: Workspace;
}

// Content types
export interface Content {
  id: string;
  workspace: string;
  createdBy: string;
  caption?: string;
  status: 'draft' | 'scheduled' | 'published';
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
}

// Media types
export interface Media {
  id: string;
  content: string;
  workspace: string;
  uploadedBy: string;
  type: 'image' | 'video';
  url: string;
  publicId: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  updatedAt: string;
}

// Social Account types
export interface SocialAccount {
  id: string;
  platform: 'facebook' | 'instagram';
  platformAccountId: string;
  accountName: string;
  pageId: string;
  tokenExpiresAt?: string;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: string;
  updatedAt: string;
}

// Publication types
export interface Publication {
  id: string;
  content: string;
  workspace: string;
  platform: 'facebook' | 'instagram';
  socialAccount: string;
  platformAccountId: string;
  status: 'pending' | 'published' | 'failed';
  platformPostId?: string;
  publishedAt?: string;
  failureReason?: string;
  attempts: number;
  lastAttemptAt?: string;
  nextAttemptAt?: string;
  createdAt: string;
  updatedAt: string;
}

// Comment types
export interface Comment {
  id: string;
  workspace: string;
  content: string;
  publication: string;
  socialAccount: string;
  platform: 'facebook' | 'instagram';
  platformCommentId: string;
  parentComment?: string;
  authorName: string;
  authorId?: string;
  message: string;
  createdTime: string;
  likeCount?: number;
  createdAt: string;
  updatedAt: string;
}

// Analytics/Metrics types
export interface Metric {
  id: string;
  workspace: string;
  content: string;
  publication: string;
  platform: 'facebook' | 'instagram';
  metricType: string;
  value: number;
  retrievedAt: string;
  createdAt: string;
  updatedAt: string;
}

// Campaign types
export interface Campaign {
  id: string;
  campaignId: string;
  name: string;
  status: string;
  objective?: string;
  startTime?: string;
  endTime?: string;
  lastSyncedAt?: string;
}

export interface CampaignInsights {
  campaignId: string;
  dateStart: string;
  dateStop: string;
  impressions?: number;
  clicks?: number;
  spend?: number;
  reach?: number;
}

// Ad Account types
export interface AdAccount {
  id: string;
  platform: 'meta';
  adAccountId: string;
  accountName: string;
  tokenExpiresAt?: string;
  status: 'connected' | 'disconnected' | 'expired' | 'error';
  createdAt: string;
  updatedAt: string;
}
