/** Convert stored documents to the shapes in src/contracts. */
import type { Types } from 'mongoose';
import type {
  AdAccount,
  Campaign,
  CampaignInsights,
  Comment,
  CommentReply,
  Content,
  Media,
  Metric,
  MetricTotal,
  Publication,
  SocialAccount,
  User,
  Workspace,
} from '../contracts';
import type { IComment } from '../models/Comment';
import type { IContent } from '../models/Content';
import type { IMetric } from '../models/Metric';
import type { IPublication } from '../models/Publication';
import type { IUser } from '../models/User';
import type { CampaignPerformance, StoredCampaign } from '../services/campaign.service';
import type { MediaResult } from '../services/media.service';
import type { MetricTotal as SummarizedMetric } from '../services/analytics.service';
import type { CommentWithReplies } from '../services/comment.service';
import type { AdAccountConnectionStatus, MetaConnectionStatus } from '../services/meta.service';
import type { StoredWorkspace } from '../services/workspace.service';

type Stored<T> = T & { _id: Types.ObjectId };
type StoredWithDates<T> = Stored<T> & { createdAt: Date; updatedAt: Date };

const date = (value?: Date | null): string | null => value?.toISOString() ?? null;

export function toUser(user: Stored<IUser>): User {
  return {
    id: user._id.toString(),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    status: user.status,
  };
}

export function toWorkspace(workspace: StoredWorkspace): Workspace {
  return {
    id: workspace._id.toString(),
    name: workspace.name,
    status: workspace.status,
    timeZone: workspace.timeZone ?? null,
  };
}

export function toContent(content: IContent): Content {
  return {
    id: content._id.toString(),
    workspace: content.workspace.toString(),
    createdBy: content.createdBy.toString(),
    caption: content.caption ?? null,
    status: content.status,
    scheduledAt: date(content.scheduledAt),
    createdAt: content.createdAt.toISOString(),
    updatedAt: content.updatedAt.toISOString(),
  };
}

function platformUrlOf({ platform, platformPostId, permalink }: IPublication): string | null {
  if (platform === 'facebook' && platformPostId) {
    return `https://www.facebook.com/${encodeURIComponent(platformPostId)}`;
  }
  return permalink ?? null;
}

export function toPublication(document: IPublication): Publication {
  const publication = document as StoredWithDates<IPublication>;
  return {
    id: publication._id.toString(),
    workspace: publication.workspace.toString(),
    content: publication.content.toString(),
    socialAccount: publication.socialAccount.toString(),
    platform: publication.platform,
    asReel: publication.asReel ?? false,
    status: publication.status,
    attempts: publication.attempts,
    platformPostId: publication.platformPostId ?? null,
    platformUrl: platformUrlOf(publication),
    publishedAt: date(publication.publishedAt),
    lastAttemptAt: date(publication.lastAttemptAt),
    nextAttemptAt: date(publication.nextAttemptAt),
    error: publication.error?.message
      ? { message: publication.error.message, code: publication.error.code ?? null }
      : null,
    createdAt: publication.createdAt.toISOString(),
    updatedAt: publication.updatedAt.toISOString(),
  };
}

export function toMedia(media: MediaResult): Media {
  return {
    ...media,
    width: media.width ?? null,
    height: media.height ?? null,
    instagram: media.instagram
      ? {
          url: media.instagram.url,
          width: media.instagram.width,
          height: media.instagram.height,
          size: media.instagram.size,
        }
      : null,
    video: media.video
      ? {
          duration: media.video.duration,
          videoCodec: media.video.videoCodec,
          audioCodec: media.video.audioCodec ?? null,
          frameRate: media.video.frameRate ?? null,
        }
      : null,
    id: media.id.toString(),
    workspace: media.workspace.toString(),
    content: media.content.toString(),
    uploadedBy: media.uploadedBy.toString(),
    createdAt: media.createdAt.toISOString(),
    updatedAt: media.updatedAt.toISOString(),
  };
}

export function toSocialAccount(account: MetaConnectionStatus): SocialAccount {
  return {
    id: account.id,
    platform: account.platform,
    platformAccountId: account.platformAccountId,
    accountName: account.accountName,
    pageId: account.pageId,
    status: account.status,
    tokenExpiresAt: date(account.tokenExpiresAt),
    dataAccessExpiresAt: date(account.dataAccessExpiresAt),
    lastCheckedAt: date(account.lastCheckedAt),
    capabilities: account.capabilities,
    missingPermissions: account.missingPermissions,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export function toAdAccount(account: AdAccountConnectionStatus): AdAccount {
  return {
    id: account.id,
    platform: account.platform,
    adAccountId: account.adAccountId,
    accountName: account.accountName,
    currency: account.currency ?? null,
    status: account.status,
    tokenExpiresAt: date(account.tokenExpiresAt),
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export function toComment(comment: CommentWithReplies): Comment {
  return { ...toCommentReply(comment), replies: comment.replies.map(toCommentReply) };
}

export function toCommentReply(document: IComment): CommentReply {
  const comment = document as Stored<IComment>;
  return {
    id: comment._id.toString(),
    workspace: comment.workspace.toString(),
    content: comment.content.toString(),
    publication: comment.publication.toString(),
    socialAccount: comment.socialAccount.toString(),
    platform: comment.platform,
    platformCommentId: comment.platformCommentId,
    parentComment: comment.parentComment?.toString() ?? null,
    authorName: comment.authorName ?? null,
    message: comment.message,
    canReply: comment.canReply,
    postedAt: date(comment.postedAt),
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
  };
}

export function toMetric(document: IMetric): Metric {
  const metric = document as Stored<IMetric>;
  return {
    id: metric._id.toString(),
    workspace: metric.workspace.toString(),
    content: metric.content.toString(),
    publication: metric.publication.toString(),
    platform: metric.platform,
    name: metric.name,
    value: metric.value,
    period: metric.period,
    measuredAt: metric.measuredAt.toISOString(),
  };
}

export function toMetricTotal(total: SummarizedMetric): MetricTotal {
  return { ...total, measuredAt: total.measuredAt.toISOString() };
}

export function toCampaign(campaign: StoredCampaign): Campaign {
  return {
    id: campaign._id.toString(),
    campaignId: campaign.campaignId,
    name: campaign.name,
    status: campaign.status,
    objective: campaign.objective ?? null,
    startTime: date(campaign.startTime),
    endTime: date(campaign.endTime),
    lastSyncedAt: date(campaign.lastSyncedAt),
  };
}

export function toCampaignInsights(insights: CampaignPerformance): CampaignInsights {
  return {
    campaignId: insights.campaignId,
    dateStart: insights.dateStart.toISOString(),
    dateStop: insights.dateStop.toISOString(),
    impressions: insights.impressions ?? null,
    clicks: insights.clicks ?? null,
    spend: insights.spend ?? null,
    currency: insights.currency ?? null,
    reach: insights.reach ?? null,
  };
}
