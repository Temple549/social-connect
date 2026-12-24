/**
 * Response shapes as the backend sends them. Publications, comments and metrics are
 * raw documents, so they carry `_id`; the other resources are mapped to `id`.
 */
export type Platform = 'facebook' | 'instagram';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface Workspace {
  id: string;
  name: string;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: User;
  workspace: Workspace;
}

export type ContentStatus = 'draft' | 'scheduled' | 'published';

export interface Content {
  id: string;
  caption?: string;
  status: ContentStatus;
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Media {
  id: string;
  type: 'image' | 'video';
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export type ConnectionStatus = 'connected' | 'disconnected' | 'expired' | 'error';

export interface SocialAccount {
  id: string;
  platform: Platform;
  accountName: string;
  status: ConnectionStatus;
}

export interface AdAccount {
  id: string;
  adAccountId: string;
  accountName: string;
  status: ConnectionStatus;
}

export interface Publication {
  _id: string;
  platform: Platform;
  status: 'pending' | 'publishing' | 'published' | 'failed';
  attempts: number;
  nextAttemptAt?: string;
  publishedAt?: string;
  error?: { message?: string; code?: string };
}

export interface Comment {
  _id: string;
  platform: Platform;
  authorName?: string;
  message: string;
  canReply: boolean;
}

export interface Metric {
  _id: string;
  content: string;
  publication: string;
  platform: Platform;
  name: string;
  value: number;
  measuredAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  status: string;
  objective?: string;
  startTime?: string;
  endTime?: string;
}

export interface CampaignInsights {
  impressions?: number;
  clicks?: number;
  spend?: number;
  reach?: number;
}

export interface DiscoveredAccounts {
  connectionId: string;
  pages: {
    pageId: string;
    pageName: string;
    instagramAccount: { id: string; username: string } | null;
  }[];
  adAccounts: { id: string; name: string; accountId: string }[];
}
