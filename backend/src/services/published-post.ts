import type { Types } from 'mongoose';
import type { Platform } from '../contracts';
import { ConflictError, NotFoundError } from '../errors';
import { Publication } from '../models/Publication';
import { ISocialAccount, SocialAccount } from '../models/SocialAccount';
import { getSocialAccountAccessToken } from './meta.service';
import { MetaRequestError } from './meta-request';
import type { StoredPublication } from './PublicationService';

export type PublishedPost = StoredPublication & { platformPostId: string };
type StoredAccount = ISocialAccount & { _id: Types.ObjectId };

const NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram' };

/** The published version of a post on one platform, limited to the workspace. */
export async function findPublishedPost(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  platform: Platform
): Promise<PublishedPost> {
  const publication = await Publication.findOne({
    content: contentId,
    workspace: workspaceId,
    platform,
    status: 'published',
  }).lean<StoredPublication>();
  if (!publication?.platformPostId) {
    throw new NotFoundError(`This post is not published to ${NAMES[platform]}.`, 'Publication');
  }
  return publication as PublishedPost;
}

/**
 * The connected account that owns a published post. Reconnecting an account creates a new
 * record, so Meta's own ID is used when the original record is gone.
 */
export async function accountOf(post: StoredPublication): Promise<StoredAccount | null> {
  const scope = { workspace: post.workspace, platform: post.platform, status: 'connected' as const };
  const original = await SocialAccount.findOne({ ...scope, _id: post.socialAccount }).lean<StoredAccount>();
  if (original) {
    if (!post.platformAccountId) {
      // Published before R4: remember Meta's ID while the account is still known.
      await Publication.updateOne(
        { _id: post._id },
        { $set: { platformAccountId: original.platformAccountId } },
        { timestamps: false }
      );
    }
    return original;
  }
  if (!post.platformAccountId) return null;
  return SocialAccount.findOne({ ...scope, platformAccountId: post.platformAccountId }).lean<StoredAccount>();
}

/** Run a Meta call with the token of the account that owns the post. */
export async function withAccountOf<T>(
  post: StoredPublication,
  work: (accessToken: string, account: StoredAccount) => Promise<T>
): Promise<T> {
  const notConnected = () =>
    new ConflictError(`The ${NAMES[post.platform]} account of this post is not connected. Reconnect it.`);
  const account = await accountOf(post);
  if (!account) throw notConnected();

  let accessToken: string;
  try {
    accessToken = await getSocialAccountAccessToken(account._id.toString(), post.workspace.toString());
  } catch (error) {
    throw (error as { status?: unknown }).status === 404 ? notConnected() : error;
  }

  try {
    return await work(accessToken, account);
  } catch (error) {
    if (error instanceof MetaRequestError && error.reason === 'reconnect') {
      await SocialAccount.updateOne(
        { _id: account._id, workspace: post.workspace, status: 'connected' },
        { $set: { status: 'expired', problemSince: new Date() } }
      );
    }
    throw error;
  }
}
