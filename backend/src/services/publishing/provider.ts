import type { Types } from 'mongoose';
import { Content } from '../../models/Content';
import { IMedia, Media } from '../../models/Media';
import { Publication } from '../../models/Publication';
import { ISocialAccount, SocialAccount } from '../../models/SocialAccount';
import { checkPost, type CheckedPost, type Platform } from '../../contracts';
import { getSocialAccountAccessToken } from '../meta.service';
import { PublishError } from './publish-error';

export interface PublishInput {
  workspaceId: Types.ObjectId;
  contentId: Types.ObjectId;
  socialAccountId: Types.ObjectId;
  /** Facebook only: send the video as a Reel. */
  asReel?: boolean;
}

/** What a provider must tell its caller, so a crash at any point can be understood later. */
export interface PublishHooks {
  /** Called right before the call that makes the post public. Throws if it must not be sent. */
  beforeSubmit(submittedText: string): Promise<void>;
  /** Instagram container, or Facebook Reel, left by an earlier attempt of the same operation. */
  containerId?: string;
  saveContainer(containerId: string | null): Promise<void>;
  /** Remember a video that Facebook has accepted, so that it can be asked about. */
  saveAcceptedVideo(videoId: string): Promise<void>;
}

/** A post is public, or the platform has accepted a video and is still preparing it. */
export type PublishResult =
  | { platformPostId: string; isPreparing?: undefined }
  | { platformPostId?: undefined; isPreparing: true };

export const noHooks: PublishHooks = {
  beforeSubmit: async () => undefined,
  saveContainer: async () => undefined,
  saveAcceptedVideo: async () => undefined,
};

export interface ReconcileInput {
  workspaceId: Types.ObjectId;
  socialAccountId: Types.ObjectId;
  submittedAt: Date;
  submittedText: string;
  /** Instagram's container, or the ID of a video or Reel on Facebook. */
  containerId?: string;
  asReel?: boolean;
  /** No further check is planned, so this answer decides. */
  lastCheck: boolean;
}

export type ReconcileResult =
  /** The ID is null when Meta confirms the post but does not say which one it is. */
  | { outcome: 'published'; platformPostId: string | null }
  | { outcome: 'not_published'; canRetry: boolean; reason?: { code: string; message: string } }
  /** Accepted, and neither public nor refused yet. */
  | { outcome: 'preparing' }
  | { outcome: 'unknown' };

const accountUnavailable = () =>
  new PublishError(
    'auth',
    'RECONNECT_REQUIRED',
    'The account is disconnected or its access has expired. Reconnect it, then reschedule.',
    {},
    404
  );

/** Get a token, turning "disconnected" and "expired" into an explained failure. */
export async function accessTokenFor(
  socialAccountId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<string> {
  try {
    return await getSocialAccountAccessToken(socialAccountId.toHexString(), workspaceId.toHexString());
  } catch (error) {
    if ((error as { status?: unknown }).status === 404) throw accountUnavailable();
    throw error;
  }
}

/** What the shared rules need to know about a post. */
export function toCheckedPost(caption: string | undefined, media: IMedia[]): CheckedPost {
  return {
    caption: caption ?? null,
    media: media.map(({ type, mimeType, size, width, height, instagram, video }) => ({
      type,
      mimeType,
      size,
      width: width ?? null,
      height: height ?? null,
      instagram,
      video: video ?? null,
    })),
  };
}

/**
 * Load a post, its media and its target account, all limited to the workspace. The rules
 * were applied when it was scheduled; this is the last guard before anything is sent.
 */
export async function loadPost(
  input: PublishInput,
  platform: Platform
): Promise<{ text: string; media: IMedia[]; account: ISocialAccount }> {
  const content = await Content.findOne({ _id: input.contentId, workspace: input.workspaceId }).lean();
  if (!content) {
    throw new PublishError('rejected', 'POST_NOT_FOUND', 'The post no longer exists.', {}, 404);
  }
  const account = await SocialAccount.findOne({
    _id: input.socialAccountId,
    workspace: input.workspaceId,
    platform,
  }).lean();
  if (!account) throw accountUnavailable();

  const media = await Media.find({ content: input.contentId, workspace: input.workspaceId })
    .sort({ createdAt: 1 })
    .lean();
  const stop = checkPost(platform, toCheckedPost(content.caption, media), input.asReel).find(({ severity }) => severity === 'stop');
  if (stop) throw new PublishError('rejected', stop.code, stop.message);
  return { text: content.caption?.trim() ?? '', media, account };
}

interface FoundPost {
  id: string;
  text: string;
  createdAt: Date;
}

/** Meta's clock and ours can differ. */
const CLOCK_SKEW_MS = 2 * 60_000;
const normalize = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * Find the post we may have sent among recent ones. It must have the same text, be
 * new enough, and not belong to another publication. Anything but exactly one match
 * is not proof.
 */
export async function findSubmittedPost(
  platform: Platform,
  posts: FoundPost[],
  input: Pick<ReconcileInput, 'submittedAt' | 'submittedText'>
): Promise<string | null> {
  const text = normalize(input.submittedText);
  if (!text) return null;

  const earliest = input.submittedAt.getTime() - CLOCK_SKEW_MS;
  const matches = posts.filter(
    (post) => normalize(post.text) === text && post.createdAt.getTime() >= earliest
  );
  if (matches.length === 0) return null;

  // Two workspaces can share a Page, so this check covers all of them.
  const claimed = await Publication.find({ platform, platformPostId: { $in: matches.map(({ id }) => id) } })
    .select('platformPostId')
    .lean();
  const taken = new Set(claimed.map((publication) => publication.platformPostId));
  const free = matches.filter(({ id }) => !taken.has(id));
  return free.length === 1 ? free[0].id : null;
}

/** Read a list of posts from a Graph API response, skipping anything malformed. */
export function readPosts(body: Record<string, unknown>, textField: string, timeField: string): FoundPost[] {
  const items = Array.isArray(body.data) ? (body.data as Array<Record<string, unknown>>) : [];
  return items.flatMap((item) => {
    const createdAt = new Date(String(item?.[timeField]));
    return typeof item?.id === 'string' && !Number.isNaN(createdAt.getTime())
      ? [{ id: item.id, text: typeof item[textField] === 'string' ? (item[textField] as string) : '', createdAt }]
      : [];
  });
}
