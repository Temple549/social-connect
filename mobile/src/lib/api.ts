import { Platform as Device } from 'react-native';
import { publicRequest, request, upload } from './client';
import type {
  AdAccount,
  AuthResult,
  Campaign,
  CampaignInsights,
  Comment,
  Content,
  DiscoveredAccounts,
  Media,
  Metric,
  Platform,
  Publication,
  SocialAccount,
} from './types';

export interface RegisterInput {
  firstName: string;
  lastName: string;
  workspaceName: string;
  email: string;
  password: string;
}

// `client: 'mobile'` asks the server for a refresh token alongside the access token.
export const login = (input: { email: string; password: string }) =>
  publicRequest<AuthResult>('/auth/login', { ...input, client: 'mobile' });
export const register = (input: RegisterInput) =>
  publicRequest<AuthResult>('/auth/register', { ...input, client: 'mobile' });
export const logout = (refreshToken: string) =>
  publicRequest<unknown>('/auth/logout', { refreshToken });

export const listContent = () => request<Content[]>('/content');
export const getContent = (id: string) => request<Content>(`/content/${id}`);
export const createContent = (caption: string) =>
  request<Content>('/content', 'POST', { caption });
export const updateContent = (id: string, caption: string) =>
  request<Content>(`/content/${id}`, 'PATCH', { caption });

export interface ScheduleInput {
  scheduledAt: string;
  targets: { platform: Platform; socialAccountId: string }[];
}
export const scheduleContent = (id: string, input: ScheduleInput) =>
  request<Content>(`/content/${id}/schedule`, 'PATCH', input);
export const listPublications = (id: string) =>
  request<Publication[]>(`/content/${id}/publications`);

export const listMedia = (contentId: string) => request<Media[]>(`/content/${contentId}/media`);
export const deleteMedia = (contentId: string, mediaId: string) =>
  request<unknown>(`/content/${contentId}/media/${mediaId}`, 'DELETE');

/** `uri` must point at a JPEG; see `lib/photo.ts`. */
export const uploadPhoto = (
  contentId: string,
  uri: string,
  onProgress: (fraction: number) => void
) =>
  upload<Media>(
    `/content/${contentId}/media`,
    async () => {
      const form = new FormData();
      if (Device.OS === 'web') {
        form.append('file', await (await fetch(uri)).blob(), 'photo.jpg');
      } else {
        // React Native streams the file from disk when given this shape.
        form.append('file', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
      }
      return form;
    },
    onProgress
  );

export const listComments = (contentId: string, platform: Platform) =>
  request<Comment[]>(`/content/${contentId}/comments?platform=${platform}`);
export const replyToComment = (contentId: string, commentId: string, message: string) =>
  request<Comment>(`/content/${contentId}/comments/${commentId}/replies`, 'POST', { message });

export const listMetrics = () => request<Metric[]>('/analytics/metrics');
/** Fetches fresh numbers from the platform and stores them. */
export const syncInsights = (contentId: string, platform: Platform) =>
  request<Metric[]>(`/content/${contentId}/insights?platform=${platform}`);

export const listAccounts = () => request<SocialAccount[]>('/social-accounts/meta');
export const disconnectAccount = (id: string) =>
  request<unknown>(`/social-accounts/meta/${id}`, 'DELETE');
/** The backend keeps disconnected ad accounts on record; to the person they are gone. */
export const listAdAccounts = async () =>
  (await request<{ adAccounts: AdAccount[] }>('/social-accounts/ad-accounts')).adAccounts.filter(
    (account) => account.status !== 'disconnected'
  );
export const disconnectAdAccount = (id: string) =>
  request<unknown>(`/social-accounts/ad-accounts/${id}`, 'DELETE');

export const startMetaConnect = () =>
  request<{ url: string }>('/social-accounts/meta/connect?client=mobile');
export const discoverAccounts = (code: string, state: string) =>
  request<DiscoveredAccounts>(
    `/social-accounts/meta/callback?${new URLSearchParams({ code, state }).toString()}`
  );
export const selectAccount = (connectionId: string, pageId: string, platform: Platform) =>
  request<unknown>('/social-accounts/meta/select', 'POST', { connectionId, pageId, platform });
export const selectAdAccount = (connectionId: string, adAccountId: string) =>
  request<unknown>('/social-accounts/meta/select-ad-account', 'POST', {
    connectionId,
    adAccountId,
  });

export const listCampaigns = async (adAccountId: string) =>
  (await request<{ campaigns: Campaign[] }>(`/campaigns?adAccountId=${adAccountId}`)).campaigns;
export const syncCampaigns = (adAccountId: string) =>
  request<{ syncedCount: number }>('/campaigns/sync', 'POST', { adAccountId });
export const getCampaignInsights = async (id: string, dateStart: string, dateStop: string) =>
  (
    await request<{ insights: CampaignInsights }>(
      `/campaigns/${id}/insights?dateStart=${dateStart}&dateStop=${dateStop}`
    )
  ).insights;
