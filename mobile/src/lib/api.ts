import { Platform as Device } from 'react-native';
import { getTokens, replaceLogin, request, upload } from './client';
import {
  endpoints,
  MAX_PAGE_SIZE,
  type ContentStatus,
  type ChangePasswordInput,
  type LoginInput,
  type MoveContentInput,
  type Platform,
  type RegisterInput,
  type ScheduleContentInput,
  type StartVideoUploadInput,
  type UpdateAccountInput,
  type UpdateWorkspaceInput,
} from './contracts';
import { mobileEndpoints } from './contracts/mobile';

/** Which apps the server still understands. */
export const getAppRequirements = async () => (await request(mobileEndpoints.mobileApp)).data;

// Account
export const login = async (body: LoginInput) =>
  (await request(mobileEndpoints.mobileLogin, { body })).data;
export const register = async (body: RegisterInput) =>
  (await request(mobileEndpoints.mobileRegister, { body })).data;
export const logout = (loginToken: string) =>
  request(mobileEndpoints.mobileLogout, { body: { loginToken } });
export const forgotPassword = async (email: string) =>
  (await request(endpoints.forgotPassword, { body: { email } })).data.message;

// Settings
export const getAccount = async () =>
  (
    await request(mobileEndpoints.mobileAccount, {
      body: { loginToken: getTokens()?.loginToken ?? '' },
    })
  ).data;
export const updateAccount = async (body: UpdateAccountInput) =>
  (await request(endpoints.updateAccount, { body })).data;
/** Keeps this phone signed in and ends all other logins. */
export const changePassword = (body: ChangePasswordInput) =>
  replaceLogin(mobileEndpoints.mobileChangePassword, body);
export const signOutOthers = () => replaceLogin(mobileEndpoints.mobileSignOutOthers);
export const resendVerification = () => request(endpoints.resendVerification);

// Home
export const getDashboard = async () => (await request(endpoints.getDashboard)).data;

// Workspace
export const getWorkspace = async () => (await request(endpoints.getWorkspace)).data;
export const updateWorkspace = async (body: UpdateWorkspaceInput) =>
  (await request(endpoints.updateWorkspace, { body })).data;

// Posts
export const listContent = (
  query: { status?: ContentStatus; page?: number; limit?: number } = {}
) => request(endpoints.listContent, { query });
export const getContent = async (id: string) =>
  (await request(endpoints.getContent, { params: { id } })).data;
export const createContent = async (caption: string) =>
  (await request(endpoints.createContent, { body: { caption } })).data;
export const updateContent = async (id: string, caption: string) =>
  (await request(endpoints.updateContent, { params: { id }, body: { caption } })).data;
/** `scheduledAt: 'now'` publishes as soon as possible, using the server's clock. */
export const scheduleContent = async (id: string, body: ScheduleContentInput) =>
  (await request(endpoints.scheduleContent, { params: { id }, body })).data;
/** Move a waiting post, keeping its accounts. Refused unless it still waits for `expectedAt`. */
export const moveContent = async (id: string, body: MoveContentInput) =>
  (await request(endpoints.moveContent, { params: { id }, body })).data;
export const getCalendar = async (from: Date, to: Date) =>
  (
    await request(endpoints.getCalendar, {
      query: { from: from.toISOString(), to: to.toISOString() },
    })
  ).data;
export const unscheduleContent = async (id: string) =>
  (await request(endpoints.unscheduleContent, { params: { id } })).data;
export const deleteContent = (id: string) => request(endpoints.deleteContent, { params: { id } });

export const listPublications = async (contentId: string) =>
  (await request(endpoints.listPublications, { params: { contentId } })).data;
/** Tell the server what the user saw on the platform. */
export const resolvePublication = async (id: string, outcome: 'published' | 'not_published') =>
  (await request(endpoints.resolvePublication, { params: { id }, body: { outcome } })).data;

export const listMedia = async (id: string) =>
  (await request(endpoints.listMedia, { params: { id } })).data;
export const deleteMedia = (contentId: string, mediaId: string) =>
  request(endpoints.deleteMedia, { params: { contentId, mediaId } });
const jpegForm = (uri: string) => async () => {
  const form = new FormData();
  if (Device.OS === 'web') {
    form.append('file', await (await fetch(uri)).blob(), 'photo.jpg');
  } else {
    // React Native streams the file from disk when given this shape.
    form.append('file', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
  }
  return form;
};
/** `uri` must point at a JPEG; see `lib/pick.ts`. */
export const uploadPhoto = async (
  id: string,
  uri: string,
  onProgress: (fraction: number) => void
) => (await upload(endpoints.uploadMedia, { id }, jpegForm(uri), onProgress)).data;
/** Videos take another way than photos; see `lib/video/upload.ts`. */
export const startVideoUpload = async (id: string, body: StartVideoUploadInput) =>
  (await request(endpoints.startVideoUpload, { params: { id }, body })).data;
export const finishVideoUpload = async (id: string, uploadId: string) =>
  (await request(endpoints.finishVideoUpload, { params: { id, uploadId } })).data;
/** Add or replace the JPEG that Instagram gets instead of the original. */
export const saveInstagramCopy = async (contentId: string, mediaId: string, uri: string) =>
  (await upload(endpoints.saveInstagramCopy, { contentId, mediaId }, jpegForm(uri))).data;
export const removeInstagramCopy = async (contentId: string, mediaId: string) =>
  (await request(endpoints.removeInstagramCopy, { params: { contentId, mediaId } })).data;

// Notifications
export const getNotifications = async () => (await request(endpoints.getNotifications)).data;
/** `upTo` is the time of the newest line that was shown. Anything later stays new. */
export const markNotificationsSeen = async (upTo: string) =>
  (await request(endpoints.markNotificationsSeen, { body: { upTo } })).data;

// Comments
export const listComments = (id: string, query: { platform: Platform; page: number }) =>
  request(endpoints.listComments, { params: { id }, query });
export const replyToComment = async (id: string, commentId: string, message: string) =>
  (await request(endpoints.replyToComment, { params: { id, commentId }, body: { message } })).data;

// Insights
export const getMetricsSummary = async () => (await request(endpoints.getMetricsSummary)).data;
export const getContentInsights = async (id: string, platform: Platform) =>
  (await request(endpoints.getContentInsights, { params: { id }, query: { platform } })).data;

// Connected accounts
export const listAccounts = async () => (await request(endpoints.listSocialAccounts)).data;
export const verifyAccount = async (accountId: string) =>
  (await request(endpoints.verifySocialAccount, { params: { accountId } })).data;
export const disconnectAccount = (accountId: string) =>
  request(endpoints.disconnectSocialAccount, { params: { accountId } });
/** The backend keeps disconnected ad accounts on record; to the person they are gone. */
export const listAdAccounts = async () =>
  (await request(endpoints.listAdAccounts)).data.filter(({ status }) => status !== 'disconnected');
export const disconnectAdAccount = (id: string) =>
  request(endpoints.disconnectAdAccount, { params: { id } });

export interface ConnectOptions {
  purpose?: 'social' | 'ads';
  /** Ask again for permissions the person declined before. */
  rerequest?: boolean;
}
export const startMetaConnect = async ({ purpose, rerequest }: ConnectOptions) =>
  (
    await request(mobileEndpoints.mobileConnectMeta, {
      query: { purpose, rerequest: rerequest ? 'true' : undefined },
    })
  ).data.url;
export const completeMetaConnect = async (code: string, state: string) =>
  (await request(endpoints.completeMetaConnection, { body: { code, state } })).data;
export const selectAccount = async (connectionId: string, pageId: string, platform: Platform) =>
  (await request(endpoints.selectSocialAccount, { body: { connectionId, pageId, platform } })).data;
/** `adAccountId` is Meta's ID from the discovery response. */
export const selectAdAccount = async (connectionId: string, adAccountId: string) =>
  (await request(endpoints.selectAdAccount, { body: { connectionId, adAccountId } })).data;

// Ads
export const listCampaigns = async (adAccountId: string) =>
  (await request(endpoints.listCampaigns, { query: { adAccountId, limit: MAX_PAGE_SIZE } })).data;
export const syncCampaigns = async (adAccountId: string) =>
  (await request(endpoints.syncCampaigns, { body: { adAccountId } })).data;
export const getCampaignInsights = async (id: string, dateStart: string, dateStop: string) =>
  (await request(endpoints.getCampaignInsights, { params: { id }, query: { dateStart, dateStop } }))
    .data;
