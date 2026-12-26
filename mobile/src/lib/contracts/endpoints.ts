// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

import { z } from 'zod';
import * as accounts from './accounts';
import * as analytics from './analytics';
import * as auth from './auth';
import * as calendar from './calendar';
import * as comments from './comments';
import * as dashboard from './dashboard';
import { dataOf, idSchema, messageSchema, pageOf } from './common';
import * as jobs from './jobs';
import * as notifications from './notifications';
import * as publishing from './publishing';

export interface EndpointContract {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path below /api/v1, with :parameters. */
  path: string;
  tag: string;
  summary: string;
  /** public: no token; user: token; workspace: token and workspace; operator: listed operators. */
  access: 'public' | 'user' | 'workspace' | 'operator';
  /** Status sent on success. 302 endpoints redirect a browser and send no body. */
  status: 200 | 201 | 302;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  /** Set when the body is a file upload in the multipart field "file". */
  upload?: true;
  /** Full response body, including the envelope. `z.undefined()` for redirects. */
  response: z.ZodType;
}

const contentParams = z.object({ id: idSchema });
const queueParams = z.object({ queueName: z.string() });
const jobParams = z.object({ jobId: z.string() });
const message = dataOf(messageSchema);

/** Every API endpoint. Routes, clients, tests and API docs are all derived from or checked against this. */
const mediaParams = z.object({ contentId: idSchema, mediaId: idSchema });

export const endpoints = {
  // Authentication
  register: { method: 'POST', path: '/auth/register', tag: 'Authentication', summary: 'Create a user and their workspace', access: 'public', status: 201, body: auth.registerSchema, response: dataOf(auth.authResultSchema) },
  login: { method: 'POST', path: '/auth/login', tag: 'Authentication', summary: 'Sign in with email and password', access: 'public', status: 200, body: auth.loginSchema, response: dataOf(auth.authResultSchema) },
  renewSession: { method: 'POST', path: '/auth/renew', tag: 'Authentication', summary: 'Get a new access token, using the login cookie of this browser', access: 'public', status: 200, response: dataOf(auth.authResultSchema) },
  logout: { method: 'POST', path: '/auth/logout', tag: 'Authentication', summary: 'End the login of this browser', access: 'public', status: 200, response: message },
  forgotPassword: { method: 'POST', path: '/auth/forgot-password', tag: 'Authentication', summary: 'Request a password reset; the answer never reveals whether the account exists', access: 'public', status: 200, body: auth.forgotPasswordSchema, response: message },
  resetPassword: { method: 'POST', path: '/auth/reset-password', tag: 'Authentication', summary: 'Set a new password with a reset token', access: 'public', status: 200, body: auth.resetPasswordSchema, response: message },
  verifyEmail: { method: 'POST', path: '/auth/verify-email', tag: 'Authentication', summary: 'Verify an email address with a token', access: 'public', status: 200, body: auth.verifyEmailSchema, response: dataOf(messageSchema.extend({ email: z.string() })) },
  resendVerification: { method: 'POST', path: '/auth/resend-verification', tag: 'Authentication', summary: 'Send another verification email', access: 'user', status: 200, response: message },
  getAccount: { method: 'GET', path: '/auth/account', tag: 'Authentication', summary: 'The signed-in user, whether their email is confirmed, and how many other logins there are', access: 'user', status: 200, response: dataOf(auth.accountSchema) },
  updateAccount: { method: 'PATCH', path: '/auth/account', tag: 'Authentication', summary: 'Change the name of the signed-in user', access: 'user', status: 200, body: auth.updateAccountSchema, response: dataOf(auth.userSchema) },
  changePassword: { method: 'POST', path: '/auth/change-password', tag: 'Authentication', summary: 'Change the password with the current one; ends all other logins', access: 'user', status: 200, body: auth.changePasswordSchema, response: message },
  signOutOthers: { method: 'POST', path: '/auth/sign-out-others', tag: 'Authentication', summary: 'End all logins of this user except the one of this browser', access: 'user', status: 200, response: message },
  checkToken: { method: 'GET', path: '/auth/protected', tag: 'Authentication', summary: 'Return the signed-in user ID', access: 'user', status: 200, response: dataOf(z.object({ userId: idSchema })) },

  // Workspace
  getWorkspace: { method: 'GET', path: '/workspace', tag: 'Workspace', summary: 'Get the signed-in user\'s workspace', access: 'workspace', status: 200, response: dataOf(auth.workspaceSchema) },
  updateWorkspace: { method: 'PATCH', path: '/workspace', tag: 'Workspace', summary: 'Change the name or the time zone; scheduled posts keep their real moment', access: 'workspace', status: 200, body: auth.updateWorkspaceSchema, response: dataOf(auth.workspaceSchema) },

  // Dashboard
  getDashboard: { method: 'GET', path: '/dashboard', tag: 'Dashboard', summary: 'The next and latest posts, comments without an answer, and drafts', access: 'workspace', status: 200, response: dataOf(dashboard.dashboardSchema) },

  // Notifications
  getNotifications: { method: 'GET', path: '/notifications', tag: 'Notifications', summary: 'What needs the user, and what was published', access: 'workspace', status: 200, response: dataOf(notifications.notificationsSchema) },
  markNotificationsSeen: { method: 'POST', path: '/notifications/seen', tag: 'Notifications', summary: 'Remember what was shown to the user', access: 'workspace', status: 200, body: notifications.seenNotificationsSchema, response: dataOf(notifications.notificationsSchema) },

  // Accounts
  listSocialAccounts: { method: 'GET', path: '/social-accounts/meta', tag: 'Accounts', summary: 'List connected Facebook and Instagram accounts', access: 'workspace', status: 200, response: dataOf(z.array(accounts.socialAccountSchema)) },
  connectMeta: { method: 'GET', path: '/social-accounts/meta/connect', tag: 'Accounts', summary: 'Get the Meta authorization URL for publishing accounts', access: 'workspace', status: 200, query: accounts.connectMetaQuerySchema, response: dataOf(accounts.authorizationUrlSchema) },
  connectMetaAds: { method: 'GET', path: '/social-accounts/meta/connect-ads', tag: 'Accounts', summary: 'Get the Meta authorization URL for ad accounts', access: 'workspace', status: 200, response: dataOf(accounts.authorizationUrlSchema) },
  metaCallback: { method: 'GET', path: '/social-accounts/meta/callback', tag: 'Accounts', summary: 'Where Facebook returns the browser; redirects to the frontend with the result in the URL fragment', access: 'public', status: 302, query: accounts.metaRedirectQuerySchema, response: z.undefined() },
  completeMetaConnection: { method: 'POST', path: '/social-accounts/meta/callback', tag: 'Accounts', summary: 'Finish the connection the signed-in user started and list accounts to choose from', access: 'workspace', status: 200, body: accounts.completeMetaConnectionSchema, response: dataOf(accounts.metaDiscoverySchema) },
  selectSocialAccount: { method: 'POST', path: '/social-accounts/meta/select', tag: 'Accounts', summary: 'Connect a discovered Page or Instagram account', access: 'workspace', status: 201, body: accounts.selectAccountSchema, response: dataOf(accounts.socialAccountSchema) },
  selectAdAccount: { method: 'POST', path: '/social-accounts/meta/select-ad-account', tag: 'Accounts', summary: 'Connect a discovered ad account', access: 'workspace', status: 201, body: accounts.selectAdAccountSchema, response: dataOf(accounts.adAccountSchema) },
  verifySocialAccount: { method: 'POST', path: '/social-accounts/meta/:accountId/verify', tag: 'Accounts', summary: 'Ask Meta whether the connection still works and update its status', access: 'workspace', status: 200, params: z.object({ accountId: idSchema }), response: dataOf(accounts.socialAccountSchema) },
  disconnectSocialAccount: { method: 'DELETE', path: '/social-accounts/meta/:accountId', tag: 'Accounts', summary: 'Disconnect an account from this workspace', access: 'workspace', status: 200, params: z.object({ accountId: idSchema }), response: message },
  listAdAccounts: { method: 'GET', path: '/social-accounts/ad-accounts', tag: 'Accounts', summary: 'List ad accounts', access: 'workspace', status: 200, response: dataOf(z.array(accounts.adAccountSchema)) },
  disconnectAdAccount: { method: 'DELETE', path: '/social-accounts/ad-accounts/:id', tag: 'Accounts', summary: 'Disconnect an ad account', access: 'workspace', status: 200, params: z.object({ id: idSchema }), response: message },

  // Publishing
  createContent: { method: 'POST', path: '/content', tag: 'Publishing', summary: 'Create a draft', access: 'workspace', status: 201, body: publishing.createContentSchema, response: dataOf(publishing.contentSchema) },
  listContent: { method: 'GET', path: '/content', tag: 'Publishing', summary: 'List content, newest first', access: 'workspace', status: 200, query: publishing.listContentQuerySchema, response: pageOf(publishing.contentSchema) },
  getContent: { method: 'GET', path: '/content/:id', tag: 'Publishing', summary: 'Get one content item', access: 'workspace', status: 200, params: contentParams, response: dataOf(publishing.contentSchema) },
  updateContent: { method: 'PATCH', path: '/content/:id', tag: 'Publishing', summary: 'Edit a caption', access: 'workspace', status: 200, params: contentParams, body: publishing.updateContentSchema, response: dataOf(publishing.contentSchema) },
  scheduleContent: { method: 'PATCH', path: '/content/:id/schedule', tag: 'Publishing', summary: 'Publish a post now or at a future time; also changes the time of a scheduled post or retries a failed one', access: 'workspace', status: 200, params: contentParams, body: publishing.scheduleContentSchema, response: dataOf(publishing.contentSchema) },
  moveContent: { method: 'PATCH', path: '/content/:id/time', tag: 'Publishing', summary: 'Move a waiting post to another time, keeping its accounts; refused if it changed meanwhile', access: 'workspace', status: 200, params: contentParams, body: calendar.moveContentSchema, response: dataOf(publishing.contentSchema) },
  unscheduleContent: { method: 'POST', path: '/content/:id/unschedule', tag: 'Publishing', summary: 'Cancel what has not been sent yet; a post that went nowhere becomes a draft', access: 'workspace', status: 200, params: contentParams, response: dataOf(publishing.contentSchema) },
  getCalendar: { method: 'GET', path: '/calendar', tag: 'Publishing', summary: 'Posts due in a range of at most 45 days', access: 'workspace', status: 200, query: calendar.calendarQuerySchema, response: dataOf(calendar.calendarSchema) },
  deleteContent: { method: 'DELETE', path: '/content/:id', tag: 'Publishing', summary: 'Delete a post that has not been published, with its media', access: 'workspace', status: 200, params: contentParams, response: message },
  listPublications: { method: 'GET', path: '/content/:contentId/publications', tag: 'Publishing', summary: 'Get the publishing outcome for each platform', access: 'workspace', status: 200, params: z.object({ contentId: idSchema }), response: dataOf(z.array(publishing.publicationSchema)) },
  resolvePublication: { method: 'POST', path: '/publications/:id/resolve', tag: 'Publishing', summary: 'Say whether a post that needs review was published', access: 'workspace', status: 200, params: z.object({ id: idSchema }), body: publishing.resolvePublicationSchema, response: dataOf(publishing.publicationSchema) },
  uploadMedia: { method: 'POST', path: '/content/:id/media', tag: 'Publishing', summary: 'Upload an image, at most 10 MB', access: 'workspace', status: 201, params: contentParams, upload: true, response: dataOf(publishing.mediaSchema) },
  startVideoUpload: { method: 'POST', path: '/content/:id/media/video', tag: 'Publishing', summary: 'Get permission to send one MP4 or MOV of at most 100 MB straight to Cloudinary', access: 'workspace', status: 201, params: contentParams, body: publishing.startVideoUploadSchema, response: dataOf(publishing.videoUploadSchema) },
  finishVideoUpload: { method: 'POST', path: '/content/:id/media/video/:uploadId/done', tag: 'Publishing', summary: 'Check a video that was sent to Cloudinary and add it to the post; may be repeated', access: 'workspace', status: 200, params: z.object({ id: idSchema, uploadId: idSchema }), response: dataOf(publishing.mediaSchema) },
  listMedia: { method: 'GET', path: '/content/:id/media', tag: 'Publishing', summary: 'List media attached to content', access: 'workspace', status: 200, params: contentParams, response: dataOf(z.array(publishing.mediaSchema)) },
  deleteMedia: { method: 'DELETE', path: '/content/:contentId/media/:mediaId', tag: 'Publishing', summary: 'Delete media', access: 'workspace', status: 200, params: mediaParams, response: message },
  saveInstagramCopy: { method: 'PUT', path: '/content/:contentId/media/:mediaId/instagram', tag: 'Publishing', summary: 'Add or replace the JPEG copy of an image that fits Instagram', access: 'workspace', status: 200, params: mediaParams, upload: true, response: dataOf(publishing.mediaSchema) },
  removeInstagramCopy: { method: 'DELETE', path: '/content/:contentId/media/:mediaId/instagram', tag: 'Publishing', summary: 'Remove the Instagram copy, so the original is used again', access: 'workspace', status: 200, params: mediaParams, response: dataOf(publishing.mediaSchema) },

  // Comments
  listComments: { method: 'GET', path: '/content/:id/comments', tag: 'Comments', summary: 'Fetch the latest comments from the platform', access: 'workspace', status: 200, params: contentParams, query: comments.listCommentsQuerySchema, response: pageOf(comments.commentSchema) },
  replyToComment: { method: 'POST', path: '/content/:id/comments/:commentId/replies', tag: 'Comments', summary: 'Reply publicly to a comment', access: 'workspace', status: 201, params: z.object({ id: idSchema, commentId: idSchema }), body: comments.replyToCommentSchema, response: dataOf(comments.commentReplySchema) },

  // Analytics
  getContentInsights: { method: 'GET', path: '/content/:id/insights', tag: 'Analytics', summary: 'Fetch current metrics for published content', access: 'workspace', status: 200, params: contentParams, query: analytics.contentInsightsQuerySchema, response: dataOf(z.array(analytics.metricSchema)) },
  listMetrics: { method: 'GET', path: '/analytics/metrics', tag: 'Analytics', summary: 'List stored metric readings, newest first', access: 'workspace', status: 200, query: analytics.listMetricsQuerySchema, response: pageOf(analytics.metricSchema) },
  getMetricsSummary: { method: 'GET', path: '/analytics/summary', tag: 'Analytics', summary: 'Total of each metric per platform', access: 'workspace', status: 200, query: analytics.metricsSummaryQuerySchema, response: dataOf(z.array(analytics.metricTotalSchema)) },
  syncCampaigns: { method: 'POST', path: '/campaigns/sync', tag: 'Analytics', summary: 'Import campaigns from an ad account', access: 'workspace', status: 200, body: analytics.syncCampaignsSchema, response: dataOf(analytics.syncCampaignsResultSchema) },
  listCampaigns: { method: 'GET', path: '/campaigns', tag: 'Analytics', summary: 'List imported campaigns', access: 'workspace', status: 200, query: analytics.listCampaignsQuerySchema, response: pageOf(analytics.campaignSchema) },
  getCampaignInsights: { method: 'GET', path: '/campaigns/:id/insights', tag: 'Analytics', summary: 'Fetch campaign performance for a date range', access: 'workspace', status: 200, params: z.object({ id: idSchema }), query: analytics.campaignInsightsQuerySchema, response: dataOf(analytics.campaignInsightsSchema) },

  // Jobs
  getWorkspaceJobs: { method: 'GET', path: '/jobs/workspace', tag: 'Jobs', summary: 'Job totals for this workspace', access: 'workspace', status: 200, response: dataOf(jobs.workspaceJobMetricsSchema) },
  getWorkspaceRateLimits: { method: 'GET', path: '/jobs/workspace/rate-limits', tag: 'Jobs', summary: 'Job rate limits for this workspace', access: 'workspace', status: 200, response: dataOf(jobs.workspaceRateLimitsSchema) },
  listQueueJobs: { method: 'GET', path: '/jobs/queues/:queueName/jobs', tag: 'Jobs', summary: 'List this workspace\'s jobs in a queue', access: 'workspace', status: 200, params: queueParams, query: jobs.listJobsQuerySchema, response: pageOf(jobs.jobSchema) },
  getQueueJob: { method: 'GET', path: '/jobs/queues/:queueName/jobs/:jobId', tag: 'Jobs', summary: 'Get one of this workspace\'s jobs', access: 'workspace', status: 200, params: queueParams.extend(jobParams.shape), response: dataOf(jobs.jobSchema) },
  getDeadLetterStats: { method: 'GET', path: '/jobs/dead-letter', tag: 'Jobs', summary: 'Totals of permanently failed jobs', access: 'workspace', status: 200, response: dataOf(jobs.deadLetterStatsSchema) },
  listDeadLetterJobs: { method: 'GET', path: '/jobs/dead-letter/jobs', tag: 'Jobs', summary: 'List permanently failed jobs', access: 'workspace', status: 200, query: jobs.listJobsQuerySchema.pick({ page: true, limit: true }), response: pageOf(jobs.deadLetterJobSchema) },
  retryDeadLetterJob: { method: 'POST', path: '/jobs/dead-letter/:jobId/retry', tag: 'Jobs', summary: 'Retry a permanently failed job', access: 'workspace', status: 200, params: jobParams, response: dataOf(jobs.deadLetterRetrySchema) },
  getJobsHealth: { method: 'GET', path: '/jobs/health', tag: 'Jobs', summary: 'Queue health across all workspaces', access: 'operator', status: 200, response: dataOf(jobs.queueHealthSchema) },
  getJobsMetrics: { method: 'GET', path: '/jobs/metrics', tag: 'Jobs', summary: 'Job metrics across all workspaces', access: 'operator', status: 200, response: dataOf(jobs.systemMetricsSchema) },
  listQueueMetrics: { method: 'GET', path: '/jobs/queues', tag: 'Jobs', summary: 'Metrics for every queue', access: 'operator', status: 200, response: dataOf(z.array(jobs.queueMetricsSchema)) },
  getQueueMetrics: { method: 'GET', path: '/jobs/queues/:queueName', tag: 'Jobs', summary: 'Metrics for one queue', access: 'operator', status: 200, params: queueParams, response: dataOf(jobs.queueMetricsSchema) },
} as const satisfies Record<string, EndpointContract>;

export type EndpointName = keyof typeof endpoints;
